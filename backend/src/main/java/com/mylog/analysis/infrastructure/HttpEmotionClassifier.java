package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.EmotionClassifier;
import com.mylog.analysis.application.JournalAnalyzer;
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
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Calls the internal emotion service ({@code emotion-model/serve.py}). No text or response is logged. */
final class HttpEmotionClassifier implements EmotionClassifier {
    private static final Set<String> CODES = Set.of("JOY", "SADNESS", "ANGER", "FEAR", "CALM", "HOPE", "ANXIETY");
    private static final int MAX_EMOTIONS = 5;
    private static final int MAX_BODY = 8192;

    private final URI endpoint;
    private final String token;
    private final Duration timeout;
    private final HttpClient client;
    private final ObjectMapper mapper;

    HttpEmotionClassifier(String url, String token, int timeoutMs) {
        this(url, token, timeoutMs, HttpClient.newHttpClient(), new ObjectMapper());
    }

    HttpEmotionClassifier(String url, String token, int timeoutMs, HttpClient client, ObjectMapper mapper) {
        URI uri = URI.create(url);
        boolean localHttp = "http".equalsIgnoreCase(uri.getScheme())
                && ("localhost".equalsIgnoreCase(uri.getHost()) || "127.0.0.1".equals(uri.getHost()));
        if (!("https".equalsIgnoreCase(uri.getScheme()) || localHttp) || uri.getHost() == null
                || uri.getUserInfo() != null || uri.getFragment() != null || uri.getQuery() != null
                || token == null || token.isBlank() || timeoutMs < 100 || timeoutMs > 10000) {
            throw new IllegalArgumentException("Invalid emotion classifier configuration");
        }
        this.endpoint = uri;
        this.token = token;
        this.timeout = Duration.ofMillis(timeoutMs);
        this.client = client;
        this.mapper = mapper;
    }

    @Override public boolean enabled() { return true; }

    @Override public Result classify(String text) {
        HttpResponse<String> response;
        try {
            String body = mapper.writeValueAsString(Map.of("text", text));
            HttpRequest request = HttpRequest.newBuilder(endpoint).timeout(timeout)
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + token)
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
            response = client.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new UnavailableException();
        } catch (Exception e) {
            throw new UnavailableException();
        }
        if (response.statusCode() != 200 || response.body() == null || response.body().length() > MAX_BODY)
            throw new UnavailableException();
        try {
            return parse(mapper.readTree(response.body()));
        } catch (UnavailableException e) {
            throw e;
        } catch (Exception e) {
            throw new UnavailableException();
        }
    }

    private static Result parse(JsonNode json) {
        JsonNode emotions = json.get("emotions");
        JsonNode version = json.get("version");
        if (emotions == null || !emotions.isArray() || emotions.size() > MAX_EMOTIONS
                || version == null || !version.isString() || !version.asText().matches("[A-Za-z0-9._:-]{1,80}"))
            throw new UnavailableException();
        List<JournalAnalyzer.ScoredCode> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (JsonNode item : emotions) {
            JsonNode code = item.get("code");
            JsonNode score = item.get("score");
            if (code == null || !code.isString() || !CODES.contains(code.asText()) || !seen.add(code.asText())
                    || score == null || !score.isNumber())
                throw new UnavailableException();
            BigDecimal value = score.decimalValue();
            if (value.signum() < 0 || value.compareTo(BigDecimal.ONE) > 0) throw new UnavailableException();
            result.add(new JournalAnalyzer.ScoredCode(code.asText(), value.setScale(5, RoundingMode.HALF_UP)));
        }
        return new Result(List.copyOf(result), version.asText());
    }
}
