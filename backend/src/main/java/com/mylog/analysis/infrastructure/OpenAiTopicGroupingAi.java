package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.FadedCheckPrompt;
import com.mylog.analysis.application.JourneyCallBudget;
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
 * {@code store: false}, plus the FADED check of the card step. Never logs prompts or responses; every problem becomes a failed result.
 */
final class OpenAiTopicGroupingAi implements TopicGroupingAi {
    static final String PROVIDER = "openai";
    static final String GROUP_VERSION = "jr-group-v2";
    static final String MERGE_VERSION = "jr-merge-v3";
    static final String FADED_VERSION = FadedCheckPrompt.VERSION;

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
    private static final Map<String, Object> FADED_SCHEMA = Map.of(
            "type", "object", "additionalProperties", false, "required", List.of("kind", "still_mentioned"),
            "properties", Map.of("kind", Map.of("type", "string", "enum", List.of("ROUTINE", "EVENT")),
                    "still_mentioned", Map.of("type", "boolean")));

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
                items("assign", item -> item.path("index").isInt() && item.path("group").isTextual()
                        ? new Assignment(item.path("index").asInt(), item.path("group").asText()) : null));
    }

    @Override
    public Result<Merge> merge(String prompt) {
        return call(prompt, TopicGroupingService.MERGE_INSTRUCTIONS, "topic_merge", MERGE_SCHEMA, MERGE_VERSION,
                items("merge", item -> item.path("pair").isInt() && item.path("name").isTextual()
                        ? new Merge(item.path("pair").asInt(), item.path("name").asText()) : null));
    }

    @Override
    public Result<Faded> faded(String prompt) {
        return call(prompt, FadedCheckPrompt.INSTRUCTIONS, "faded_check", FADED_SCHEMA, FADED_VERSION, content -> {
            String kind = content.path("kind").asText(null);
            if (!("ROUTINE".equals(kind) || "EVENT".equals(kind)) || !content.path("still_mentioned").isBoolean())
                return null;
            return List.of(new Faded(kind, content.path("still_mentioned").asBoolean()));
        });
    }

    /** Parses {@code field} as an array of items; null (a failed call) when any item is malformed. */
    private static <T> Function<JsonNode, List<T>> items(String field, Function<JsonNode, T> parse) {
        return content -> {
            JsonNode items = content.path(field);
            if (!items.isArray() || items.size() > 500) return null;
            List<T> out = new ArrayList<>();
            for (JsonNode item : items) {
                T parsed = parse.apply(item);
                if (parsed == null) return null;
                out.add(parsed);
            }
            return out;
        };
    }

    private <T> Result<T> call(String prompt, String instructions, String schemaName, Map<String, Object> schema,
                               String version, Function<JsonNode, List<T>> parse) {
        int input = 0, output = 0;
        try {
            Duration allowed = JourneyCallBudget.remaining(timeout);
            if (allowed.isZero()) return Result.failed(PROVIDER, model, version);
            Map<String, Object> body = Map.of(
                    "model", model,
                    "store", false,
                    "messages", List.of(Map.of("role", "system", "content", instructions),
                            Map.of("role", "user", "content", prompt)),
                    "response_format", Map.of("type", "json_schema", "json_schema",
                            Map.of("name", schemaName, "strict", true, "schema", schema)));
            var response = transport.postJson(endpoint, apiKey, allowed, mapper.writeValueAsString(body));
            if (response.body() == null || response.body().length() > 262144)
                return Result.failed(PROVIDER, model, version);
            JsonNode envelope = mapper.readTree(response.body());
            input = Math.max(0, envelope.path("usage").path("prompt_tokens").asInt(0));
            output = Math.max(0, envelope.path("usage").path("completion_tokens").asInt(0));
            if (response.statusCode() != 200) return failed(version, input, output);
            JsonNode choice = envelope.path("choices").path(0);
            JsonNode message = choice.path("message");
            if (!"stop".equals(choice.path("finish_reason").asText(null)) || message.hasNonNull("refusal")
                    || !message.path("content").isTextual()) return failed(version, input, output);
            List<T> out = parse.apply(mapper.readTree(message.path("content").asText()));
            if (out == null) return failed(version, input, output);
            return new Result<>(true, out, PROVIDER, model, version, input, output, cost(input, output));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return failed(version, input, output);
        } catch (Exception e) {
            return failed(version, input, output);
        }
    }

    private <T> Result<T> failed(String version, int input, int output) {
        return new Result<>(false, List.of(), PROVIDER, model, version, input, output, cost(input, output));
    }

    private BigDecimal cost(int input, int output) {
        return inputUsdPerMillion.multiply(BigDecimal.valueOf(input)).add(outputUsdPerMillion.multiply(BigDecimal.valueOf(output)))
                .divide(BigDecimal.valueOf(1_000_000), 6, RoundingMode.HALF_UP);
    }
}
