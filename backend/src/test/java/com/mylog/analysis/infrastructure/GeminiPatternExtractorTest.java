package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.PatternSignalValidator;
import com.mylog.analysis.application.TopicValidator;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class GeminiPatternExtractorTest {
    final ObjectMapper mapper = new ObjectMapper();
    final AtomicReference<String> sent = new AtomicReference<>();
    static final String TEXT = "Sáng họp với sếp tôi rất lo. Tối chơi với con tôi thấy vui.";

    @Test void readsBackendContractWithTopicSpecificMoodsAndNativeSchema() throws Exception {
        var reader = reader(200, envelope("STOP", Map.of("signals", List.of(), "valence", 0, "topics", List.of(
                Map.of("subject", "họp với sếp", "quote", "Sáng họp với sếp tôi rất lo.", "valence", -1),
                Map.of("subject", "chơi với con", "quote", "Tối chơi với con tôi thấy vui.", "valence", 1)))));
        var result = reader.read("Một ngày", TEXT);
        assertTrue(result.succeeded());
        assertEquals("gemini", result.provider());
        assertEquals(GeminiPatternExtractor.READ_VERSION, result.version());
        assertEquals(List.of(-1, 1), result.topics().stream().map(t -> t.valence()).toList());
        assertEquals(0, result.entryValence());
        assertEquals(120, result.inputTokens());
        assertEquals(37, result.outputTokens(), "30 visible + 7 thinking, not total token count again");
        assertEquals(2, TopicValidator.accept(result.topics(), "Một ngày", TEXT).size());
        var body = mapper.readTree(sent.get());
        var user = mapper.readTree(body.path("contents").path(0).path("parts").path(0).path("text").asText());
        assertEquals(2, user.size());
        assertEquals(TEXT, user.path("journalText").asText());
        var schema = body.path("generationConfig").path("responseJsonSchema");
        assertEquals(List.of("topics", "valence", "signals"), mapper.convertValue(schema.path("required"), List.class));
        assertFalse(sent.get().contains("api-key"));
    }

    @Test void standaloneThinkingSignalsKeepTheExistingValidator() {
        String text = "Mình cứ nghĩ lại cuộc nói chuyện hôm qua.";
        var result = reader(200, envelope("STOP", Map.of("signals", List.of(Map.of("code", "RUMINATION",
                "quote", text, "confidence", .9))))).extract("", text);
        assertTrue(result.succeeded());
        assertEquals(1, PatternSignalValidator.accept(result.signals(), "", text).size());
        assertEquals(GeminiPatternExtractor.EXTRACT_VERSION, result.version());
    }

    @Test void invalidShapeTruncationAndMalformedContentFailButKeepReturnedUsage() {
        for (String body : List.of(envelope("MAX_TOKENS", Map.of("signals", List.of())),
                envelope("STOP", Map.of("signals", List.of())),
                envelope("STOP", Map.of("signals", List.of(), "topics", List.of(), "valence", 9)))) {
            var result = reader(200, body).read("", TEXT);
            assertFalse(result.succeeded());
            assertEquals(120, result.inputTokens());
            assertEquals(37, result.outputTokens());
            assertTrue(result.estimatedCostUsd().signum() > 0);
        }
        String invalid = envelope("STOP", Map.of("signals", List.of())).replace("{\\\"signals\\\":[]}", "not-json");
        assertFalse(reader(200, invalid).read("", TEXT).succeeded());
    }

    @Test void quotaAndUnavailableOpenCooldownWithoutRepeatedRequests() {
        for (int code : List.of(429, 503)) {
            AtomicInteger calls = new AtomicInteger();
            var reader = new GeminiPatternExtractor("https://api.example.test/v1beta", "gemini-test", "key", 5000,
                    mapper, BigDecimal.ZERO, BigDecimal.ZERO, (u, k, t, b) -> {
                calls.incrementAndGet(); return new GeminiPatternExtractor.HttpTransport.Response(code, "{}", "120");
            });
            assertFalse(reader.read("", TEXT).succeeded());
            assertFalse(reader.read("", TEXT).succeeded());
            assertEquals(1, calls.get());
        }
    }

    @Test void interruptionIsPreservedAndBodiesAreNotExposed() {
        var reader = new GeminiPatternExtractor("https://api.example.test/v1beta", "gemini-test", "key", 5000,
                mapper, BigDecimal.ZERO, BigDecimal.ZERO, (u, k, t, b) -> { throw new InterruptedException(); });
        try { assertFalse(reader.read("", TEXT).succeeded()); assertTrue(Thread.currentThread().isInterrupted()); }
        finally { Thread.interrupted(); }
    }

    @Test void disallowsNonTlsRemoteEndpointsAndKeyInUrl() {
        for (String endpoint : List.of("http://remote.example.test", "https://key@api.example.test/v1beta",
                "https://api.example.test/v1beta?key=secret"))
            assertThrows(IllegalArgumentException.class, () -> new GeminiPatternExtractor(endpoint, "m", "key", 5000,
                    mapper, BigDecimal.ZERO, BigDecimal.ZERO, (u, k, t, b) -> null));
    }

    GeminiPatternExtractor reader(int status, String body) {
        return new GeminiPatternExtractor("https://api.example.test/v1beta", "gemini-test", "key", 5000, mapper,
                new BigDecimal(".3"), new BigDecimal("2.5"), (u, k, t, b) -> {
            assertEquals("/v1beta/models/gemini-test:generateContent", u.getPath());
            assertNull(u.getQuery()); sent.set(b); return new GeminiPatternExtractor.HttpTransport.Response(status, body);
        });
    }

    String envelope(String finish, Object content) {
        return mapper.writeValueAsString(Map.of("candidates", List.of(Map.of("finishReason", finish,
                "content", Map.of("parts", List.of(Map.of("text", mapper.writeValueAsString(content)))))),
                "usageMetadata", Map.of("promptTokenCount", 120, "candidatesTokenCount", 30, "thoughtsTokenCount", 7,
                        "totalTokenCount", 157)));
    }
}
