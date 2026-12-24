package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.PatternExtractor;
import com.mylog.analysis.application.JourneyCallBudget;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/** Native generateContent reader. Local synthetic prototype; bodies and keys are never logged. */
final class GeminiPatternExtractor implements PatternExtractor {
    static final String PROVIDER = "gemini";
    static final String READ_VERSION = "jr-read-gemini-v1";
    static final String EXTRACT_VERSION = "tp-v1-gemini-v1";
    private static final int MAX_RESPONSE_BYTES = 262144;

    @FunctionalInterface
    interface HttpTransport {
        record Response(int status, String body, String retryAfter) {
            Response(int status, String body) { this(status, body, null); }
        }
        Response post(URI uri, String key, Duration timeout, String body) throws Exception;
    }

    private final URI endpoint;
    private final String model;
    private final String key;
    private final Duration timeout;
    private final ObjectMapper mapper;
    private final BigDecimal inputPrice;
    private final BigDecimal outputPrice;
    private final HttpTransport transport;
    private final AtomicLong unavailableUntil = new AtomicLong();

    GeminiPatternExtractor(String baseUrl, String model, String key, int timeoutMs, ObjectMapper mapper,
                           BigDecimal inputPrice, BigDecimal outputPrice, HttpTransport transport) {
        URI base = URI.create(baseUrl);
        boolean local = "http".equals(base.getScheme())
                && List.of("localhost", "127.0.0.1").contains(base.getHost());
        if (!("https".equals(base.getScheme()) || local) || base.getHost() == null
                || base.getUserInfo() != null || base.getQuery() != null || base.getFragment() != null
                || model == null || !model.matches("[A-Za-z0-9._-]{1,120}")
                || key == null || key.isBlank() || timeoutMs < 1000 || timeoutMs > 60000
                || mapper == null || transport == null || inputPrice == null || inputPrice.signum() < 0
                || outputPrice == null || outputPrice.signum() < 0)
            throw new IllegalArgumentException("Invalid Gemini reader configuration");
        this.endpoint = URI.create(baseUrl.replaceAll("/+$", "") + "/models/" + model + ":generateContent");
        this.model = model; this.key = key; this.timeout = Duration.ofMillis(timeoutMs);
        this.mapper = mapper; this.inputPrice = inputPrice; this.outputPrice = outputPrice; this.transport = transport;
    }

    @Override public Result extract(String title, String plainText) { return call(title, plainText, false); }
    @Override public Result read(String title, String plainText) { return call(title, plainText, true); }

    private Result call(String title, String plainText, boolean reading) {
        String version = reading ? READ_VERSION : EXTRACT_VERSION;
        long blocked = unavailableUntil.get();
        if (blocked != 0 && System.nanoTime() - blocked < 0) return Result.failed(PROVIDER, model, version);
        Duration allowed = JourneyCallBudget.remaining(timeout);
        if (allowed.isZero()) return Result.failed(PROVIDER, model, version);
        int input = 0, output = 0;
        try {
            String text = plainText == null ? "" : plainText;
            if (text.length() > OpenAiPatternExtractor.MAX_TEXT_LENGTH)
                text = text.substring(0, OpenAiPatternExtractor.MAX_TEXT_LENGTH);
            var body = Map.of(
                    "systemInstruction", Map.of("parts", List.of(Map.of("text", reading
                            ? OpenAiPatternExtractor.READ_INSTRUCTIONS : OpenAiPatternExtractor.INSTRUCTIONS))),
                    "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text",
                            mapper.writeValueAsString(Map.of("title", title == null ? "" : title, "journalText", text)))))),
                    "generationConfig", Map.of("temperature", 0, "maxOutputTokens", 4096,
                            "responseMimeType", "application/json", "responseJsonSchema", reading
                                    ? OpenAiPatternExtractor.READ_SCHEMA : OpenAiPatternExtractor.SCHEMA));
            var response = transport.post(endpoint, key, allowed, mapper.writeValueAsString(body));
            if (response.status() == 429 || response.status() == 503)
                unavailableUntil.set(System.nanoTime() + retryDelay(response.retryAfter()).toNanos());
            if (response.body() == null || response.body().length() > MAX_RESPONSE_BYTES)
                return failed(version, input, output);
            JsonNode envelope = mapper.readTree(response.body());
            JsonNode usage = envelope.path("usageMetadata");
            input = tokens(usage, "promptTokenCount");
            output = Math.addExact(tokens(usage, "candidatesTokenCount"), tokens(usage, "thoughtsTokenCount"));
            if (response.status() != 200 || envelope.path("promptFeedback").hasNonNull("blockReason"))
                return failed(version, input, output);
            JsonNode candidates = envelope.path("candidates");
            if (!candidates.isArray() || candidates.size() != 1) return failed(version, input, output);
            JsonNode candidate = candidates.path(0);
            if (!"STOP".equals(candidate.path("finishReason").asText())) return failed(version, input, output);
            JsonNode parts = candidate.path("content").path("parts");
            if (!parts.isArray()) return failed(version, input, output);
            StringBuilder content = new StringBuilder();
            for (JsonNode part : parts) {
                if (part.path("thought").asBoolean(false)) continue;
                if (!part.path("text").isTextual()) return failed(version, input, output);
                content.append(part.path("text").asText());
            }
            JsonNode result = mapper.readTree(content.toString());
            if (result == null || !result.isObject()) return failed(version, input, output);
            JsonNode signals = result.path("signals");
            if (!signals.isArray() || signals.size() > 5) return failed(version, input, output);
            List<Signal> parsedSignals = new ArrayList<>();
            for (JsonNode signal : signals) {
                if (!signal.path("code").isTextual() || !signal.path("quote").isTextual()
                        || !signal.path("confidence").isNumber()) return failed(version, input, output);
                parsedSignals.add(new Signal(signal.path("code").asText(), signal.path("confidence").decimalValue(),
                        signal.path("quote").asText()));
            }
            List<Topic> parsedTopics = new ArrayList<>();
            Integer entryMood = null;
            if (reading) {
                JsonNode topics = result.path("topics");
                if (!topics.isArray() || topics.size() > 4 || !validMood(result.path("valence")))
                    return failed(version, input, output);
                entryMood = result.path("valence").asInt();
                for (JsonNode topic : topics) {
                    if (!topic.path("subject").isTextual() || !topic.path("quote").isTextual()
                            || !validMood(topic.path("valence"))) return failed(version, input, output);
                    parsedTopics.add(new Topic(topic.path("subject").asText(), topic.path("valence").asInt(),
                            topic.path("quote").asText()));
                }
            }
            return new Result(true, parsedSignals, parsedTopics, entryMood, PROVIDER, model, version,
                    input, output, cost(input, output));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return failed(version, input, output);
        } catch (Exception ignored) {
            return failed(version, input, output);
        }
    }

    private static boolean validMood(JsonNode value) { return value.isInt() && value.asInt() >= -2 && value.asInt() <= 2; }
    private static Duration retryDelay(String header) {
        long seconds = 60;
        if (header != null) {
            try { seconds = Long.parseLong(header.strip()); }
            catch (NumberFormatException ignored) {
                try { seconds = Duration.between(java.time.Instant.now(), java.time.ZonedDateTime.parse(header,
                        java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).toSeconds(); }
                catch (RuntimeException invalid) { /* Use a bounded default, never expose provider headers. */ }
            }
        }
        return Duration.ofSeconds(Math.max(60, Math.min(86400, seconds)));
    }
    private static int tokens(JsonNode usage, String field) {
        JsonNode value = usage.path(field);
        return value.isIntegralNumber() && value.canConvertToInt() ? Math.max(0, value.asInt()) : 0;
    }
    private Result failed(String version, int input, int output) {
        return new Result(false, List.of(), List.of(), null, PROVIDER, model, version, input, output, cost(input, output));
    }
    private BigDecimal cost(int input, int output) {
        return inputPrice.multiply(BigDecimal.valueOf(input)).add(outputPrice.multiply(BigDecimal.valueOf(output)))
                .divide(BigDecimal.valueOf(1_000_000), 6, RoundingMode.HALF_UP);
    }

    static HttpTransport defaultTransport(HttpClient client) {
        return (uri, key, timeout, body) -> {
            var request = HttpRequest.newBuilder(uri).timeout(timeout).header("Content-Type", "application/json")
                    .header("x-goog-api-key", key).POST(HttpRequest.BodyPublishers.ofString(body)).build();
            var response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (var stream = response.body()) {
                byte[] bytes = stream.readNBytes(MAX_RESPONSE_BYTES + 1);
                return new HttpTransport.Response(response.statusCode(), bytes.length > MAX_RESPONSE_BYTES ? null
                        : new String(bytes, java.nio.charset.StandardCharsets.UTF_8), response.headers().firstValue("Retry-After").orElse(null));
            }
        };
    }
}
