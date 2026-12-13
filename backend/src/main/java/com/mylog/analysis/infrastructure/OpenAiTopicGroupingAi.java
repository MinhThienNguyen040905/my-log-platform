package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicGroupingAi;
import com.mylog.analysis.application.TopicGroupingService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * LOCAL PROTOTYPE ONLY, like {@link OpenAiPatternExtractor} (same {@code mylog.patterns.ai.*} settings, refused
 * outside the {@code local} profile): grouping and merge calls of the journey with strict JSON schemas and
 * {@code store: false}. Never logs prompts or responses; every problem becomes a failed result.
 */
final class OpenAiTopicGroupingAi implements TopicGroupingAi {
    static final String PROVIDER = "openai";
    static final String GROUP_VERSION = "jr-group-v2";
    static final String MERGE_VERSION = "jr-merge-v3";

    private static final Map<String, Object> GROUP_SCHEMA = Map.of(
            "type", "object", "additionalProperties", false, "required", List.of("assign"),
            "properties", Map.of("assign", Map.of("type", "array", "items", Map.of(
                    "type", "object", "additionalProperties", false, "required", List.of("index", "group"),
                    "properties", Map.of("index", Map.of("type", "integer"), "group", Map.of("type", "string"))))));
    private static final Map<String, Object> MERGE_SCHEMA = Map.of(
            "type", "object", "additionalProperties", false, "required", List.of("merge"),
            "properties", Map.of("merge", Map.of("type", "array", "items", Map.of(
                    "type", "object", "additionalProperties", false, "required", List.of("pair", "name"),
                    "properties", Map.of("pair", Map.of("type", "integer"), "name", Map.of("type", "string"))))));

    private final URI endpoint;
    private final String model;
    private final String apiKey;
    private final Duration timeout;
    private final ObjectMapper mapper;
    private final BigDecimal inputUsdPerMillion;
    private final BigDecimal outputUsdPerMillion;
    private final OpenAiPatternExtractor.HttpTransport transport;

    OpenAiTopicGroupingAi(String endpoint, String model, String apiKey, int timeoutMs, ObjectMapper mapper,
                          BigDecimal inputUsdPerMillion, BigDecimal outputUsdPerMillion,
                          OpenAiPatternExtractor.HttpTransport transport) {
        // Same configuration rules as the extractor, which validates them on construction.
        new OpenAiPatternExtractor(endpoint, model, apiKey, timeoutMs, mapper, inputUsdPerMillion, outputUsdPerMillion,
                transport);
        this.endpoint = URI.create(endpoint);
        this.model = model;
        this.apiKey = apiKey;
        this.timeout = Duration.ofMillis(timeoutMs);
        this.mapper = mapper;
        this.inputUsdPerMillion = inputUsdPerMillion;
        this.outputUsdPerMillion = outputUsdPerMillion;
        this.transport = transport;
    }

    @Override
    public Result<Assignment> assign(String prompt) {
        return call(prompt, TopicGroupingService.GROUP_INSTRUCTIONS, "topic_grouping", GROUP_SCHEMA, GROUP_VERSION,
                "assign", item -> item.path("index").isInt() && item.path("group").isTextual()
                        ? new Assignment(item.path("index").asInt(), item.path("group").asText()) : null);
    }

    @Override
    public Result<Merge> merge(String prompt) {
        return call(prompt, TopicGroupingService.MERGE_INSTRUCTIONS, "topic_merge", MERGE_SCHEMA, MERGE_VERSION,
                "merge", item -> item.path("pair").isInt() && item.path("name").isTextual()
                        ? new Merge(item.path("pair").asInt(), item.path("name").asText()) : null);
    }

    private <T> Result<T> call(String prompt, String instructions, String schemaName, Map<String, Object> schema,
                               String version, String field, Function<JsonNode, T> parse) {
        try {
            Map<String, Object> body = Map.of(
                    "model", model,
                    "store", false,
                    "messages", List.of(Map.of("role", "system", "content", instructions),
                            Map.of("role", "user", "content", prompt)),
                    "response_format", Map.of("type", "json_schema", "json_schema",
                            Map.of("name", schemaName, "strict", true, "schema", schema)));
            var response = transport.postJson(endpoint, apiKey, timeout, mapper.writeValueAsString(body));
            if (response.statusCode() != 200 || response.body() == null || response.body().length() > 262144)
                return Result.failed(PROVIDER, model, version);
            JsonNode envelope = mapper.readTree(response.body());
            JsonNode choice = envelope.path("choices").path(0);
            JsonNode message = choice.path("message");
            if (!"stop".equals(choice.path("finish_reason").asText(null)) || message.hasNonNull("refusal")
                    || !message.path("content").isTextual()) return Result.failed(PROVIDER, model, version);
            JsonNode items = mapper.readTree(message.path("content").asText()).path(field);
            if (!items.isArray() || items.size() > 500) return Result.failed(PROVIDER, model, version);
            List<T> out = new ArrayList<>();
            for (JsonNode item : items) {
                T parsed = parse.apply(item);
                if (parsed == null) return Result.failed(PROVIDER, model, version);
                out.add(parsed);
            }
            int input = Math.max(0, envelope.path("usage").path("prompt_tokens").asInt(0));
            int output = Math.max(0, envelope.path("usage").path("completion_tokens").asInt(0));
            BigDecimal cost = inputUsdPerMillion.multiply(BigDecimal.valueOf(input))
                    .add(outputUsdPerMillion.multiply(BigDecimal.valueOf(output)))
                    .divide(BigDecimal.valueOf(1_000_000), 6, RoundingMode.HALF_UP);
            return new Result<>(true, out, PROVIDER, model, version, input, output, cost);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Result.failed(PROVIDER, model, version);
        } catch (Exception e) {
            return Result.failed(PROVIDER, model, version);
        }
    }
}
