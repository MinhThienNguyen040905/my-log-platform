package com.mylog.analysis.infrastructure;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class OpenAiJournalAnalyzerTest {
    @Test void sendsMinimalJournalAndParsesStructuredResponse() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> body = new AtomicReference<>();
        AtomicReference<String> authorization = new AtomicReference<>();
        ObjectMapper mapper = new ObjectMapper();
        server.createContext("/v1/chat/completions", exchange -> {
            authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String content = """
                    {"sentiment":"NEUTRAL","sentimentScore":0.5,"emotions":[{"code":"CALM","score":0.5}],
                     "topics":[{"code":"OTHER","score":0.5}],"reflection":"Bạn có thể suy ngẫm thêm."}
                    """;
            byte[] result = mapper.writeValueAsString(java.util.Map.of(
                    "model", "test-model",
                    "choices", java.util.List.of(java.util.Map.of("finish_reason", "stop",
                            "message", java.util.Map.of("content", content))),
                    "usage", java.util.Map.of("prompt_tokens", 10, "completion_tokens", 20)))
                    .getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, result.length);
            exchange.getResponseBody().write(result);
            exchange.close();
        });
        server.start();
        try {
            var analyzer = new OpenAiJournalAnalyzer(
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/v1/chat/completions",
                    "test-model", "test-key", 2000, BigDecimal.ONE, BigDecimal.ONE, mapper);
            var result = analyzer.analyze("Synthetic title", "Synthetic text");
            assertEquals("NEUTRAL", result.sentiment());
            assertEquals(10, result.inputTokens());
            assertEquals(new BigDecimal("0.000030"), result.estimatedCostUsd());
            assertEquals("Bearer test-key", authorization.get());
            var request = mapper.readTree(body.get());
            assertFalse(request.get("store").asBoolean());
            assertEquals("json_schema", request.get("response_format").get("type").asText());
            // The schema lists the spec's codes, so the model cannot invent one (e.g. "TIREDNESS").
            var props = request.at("/response_format/json_schema/schema/properties");
            assertEquals(java.util.List.of("JOY", "SADNESS", "ANGER", "FEAR", "CALM", "HOPE", "ANXIETY"),
                    mapper.convertValue(props.at("/emotions/items/properties/code/enum"), java.util.List.class));
            assertEquals(java.util.List.of("WORK", "RELATIONSHIPS", "HEALTH", "SLEEP", "SELF_CARE", "OTHER"),
                    mapper.convertValue(props.at("/topics/items/properties/code/enum"), java.util.List.class));
            assertEquals("journal-structured-v2", result.promptVersion());
            // Fixed field order: a shuffled order made a grammar-decoding provider pad until the token limit.
            var names = new java.util.ArrayList<String>();
            props.propertyNames().forEach(names::add);
            assertEquals(java.util.List.of("sentiment", "sentimentScore", "emotions", "topics", "reflection"), names);
            var codeNames = new java.util.ArrayList<String>();
            props.at("/emotions/items/properties").propertyNames().forEach(codeNames::add);
            assertEquals(java.util.List.of("code", "score"), codeNames);
            assertTrue(body.get().contains("Synthetic text"));
            assertFalse(body.get().contains("userId"));
        } finally {
            server.stop(0);
        }
    }

    @Test void acceptsCloudflareWorkersAiModelNamesAndEnvelope() throws Exception {
        String cfModel = "@cf/aisingapore/gemma-sea-lion-v4-27b-it";
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> body = new AtomicReference<>();
        ObjectMapper mapper = new ObjectMapper();
        server.createContext("/ai/v1/chat/completions", exchange -> {
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String content = """
                    {"sentiment":"MIXED","sentimentScore":0.4,"emotions":[{"code":"CALM","score":0.3}],
                     "topics":[{"code":"WORK","score":0.6}],"reflection":"Bạn có thể nhìn lại ngày hôm nay."}
                    """;
            // Cloudflare's OpenAI-compatible envelope: '@cf/...' model, extra usage.neurons, null refusal.
            java.util.Map<String, Object> message = new java.util.HashMap<>();
            message.put("role", "assistant");
            message.put("content", content);
            message.put("refusal", null);
            byte[] result = mapper.writeValueAsString(java.util.Map.of(
                    "model", cfModel,
                    "choices", java.util.List.of(java.util.Map.of("finish_reason", "stop", "message", message)),
                    "usage", java.util.Map.of("prompt_tokens", 100, "completion_tokens", 50, "neurons", 3.2)))
                    .getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, result.length);
            exchange.getResponseBody().write(result);
            exchange.close();
        });
        server.start();
        try {
            var analyzer = new OpenAiJournalAnalyzer(
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/ai/v1/chat/completions",
                    cfModel, "test-key", 2000, new BigDecimal("0.351"), new BigDecimal("0.555"), mapper);
            var result = analyzer.analyze("Synthetic title", "Synthetic text");
            assertEquals("MIXED", result.sentiment());
            assertEquals(cfModel, result.model());
            assertEquals(cfModel, result.modelVersion());
            assertEquals(cfModel, mapper.readTree(body.get()).get("model").asText());
        } finally {
            server.stop(0);
        }
    }

    @Test void rejectsModelNamesWithCharactersOutsideTheAllowList() {
        for (String bad : java.util.List.of("model with space", "model?x=1", "model\nnext", "")) {
            assertThrows(IllegalArgumentException.class, () -> new OpenAiJournalAnalyzer(
                    "https://api.example.com/v1/chat/completions", bad, "key", 2000,
                    BigDecimal.ONE, BigDecimal.ONE, new ObjectMapper()), bad);
        }
    }

    @Test void rejectsNonTlsRemoteEndpoint() {
        assertThrows(IllegalArgumentException.class, () -> new OpenAiJournalAnalyzer(
                "http://example.com/v1/chat/completions", "model", "key", 2000,
                BigDecimal.ONE, BigDecimal.ONE, new ObjectMapper()));
    }
}
