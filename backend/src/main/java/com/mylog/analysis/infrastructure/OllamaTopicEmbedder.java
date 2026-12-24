package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicEmbedder;
import com.mylog.analysis.application.JourneyCallBudget;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Ollama {@code /api/embed} adapter for bge-m3 (spec/15 §7.5). Topic text is sensitive, so the endpoint must be
 * internal: plain http is only accepted for localhost or a single-label host name (a container in the same
 * network); anything else needs https. Never logs request or response bodies; every problem returns null.
 */
final class OllamaTopicEmbedder implements TopicEmbedder {
    static final int BATCH = 32;

    @FunctionalInterface
    interface HttpTransport {
        record Response(int statusCode, String body) {}
        Response postJson(URI endpoint, Duration timeout, String jsonBody) throws Exception;
    }

    private final URI endpoint;
    private final String model;
    private final Duration timeout;
    private final ObjectMapper mapper;
    private final HttpTransport transport;

    OllamaTopicEmbedder(String baseUrl, String model, int timeoutMs, ObjectMapper mapper) {
        this(baseUrl, model, timeoutMs, mapper, defaultTransport(HttpClient.newHttpClient()));
    }

    OllamaTopicEmbedder(String baseUrl, String model, int timeoutMs, ObjectMapper mapper, HttpTransport transport) {
        URI base = URI.create(baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl);
        String host = base.getHost();
        boolean internalHttp = "http".equalsIgnoreCase(base.getScheme()) && host != null
                && ("localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host) || !host.contains("."));
        if (!("https".equalsIgnoreCase(base.getScheme()) || internalHttp) || host == null || base.getUserInfo() != null
                || base.getQuery() != null || base.getFragment() != null
                || model == null || !model.matches("[A-Za-z0-9._:/-]{1,120}")
                || timeoutMs < 1000 || timeoutMs > 300000 || mapper == null || transport == null)
            throw new IllegalArgumentException("Invalid journey embedding configuration");
        this.endpoint = URI.create(base + "/api/embed");
        this.model = model;
        this.timeout = Duration.ofMillis(timeoutMs);
        this.mapper = mapper;
        this.transport = transport;
    }

    @Override
    public List<float[]> embed(List<String> texts) {
        try {
            List<float[]> out = new ArrayList<>(texts.size());
            for (int start = 0; start < texts.size(); start += BATCH) {
                Duration allowed = JourneyCallBudget.remaining(timeout);
                if (allowed.isZero()) return null;
                List<String> chunk = texts.subList(start, Math.min(texts.size(), start + BATCH));
                var response = transport.postJson(endpoint, allowed,
                        mapper.writeValueAsString(Map.of("model", model, "input", chunk)));
                if (response.statusCode() != 200 || response.body() == null) return null;
                JsonNode vectors = mapper.readTree(response.body()).path("embeddings");
                if (!vectors.isArray() || vectors.size() != chunk.size()) return null;
                for (JsonNode vector : vectors) {
                    if (!vector.isArray() || vector.size() != DIMENSIONS) return null;
                    float[] values = new float[DIMENSIONS];
                    for (int i = 0; i < DIMENSIONS; i++) {
                        if (!vector.get(i).isNumber()) return null;
                        values[i] = vector.get(i).floatValue();
                    }
                    out.add(values);
                }
            }
            return out;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception e) {
            return null;
        }
    }

    private static HttpTransport defaultTransport(HttpClient client) {
        return (uri, to, json) -> {
            HttpRequest request = HttpRequest.newBuilder(uri).timeout(to).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json)).build();
            HttpResponse<String> res = client.send(request, HttpResponse.BodyHandlers.ofString());
            return new HttpTransport.Response(res.statusCode(), res.body());
        };
    }
}
