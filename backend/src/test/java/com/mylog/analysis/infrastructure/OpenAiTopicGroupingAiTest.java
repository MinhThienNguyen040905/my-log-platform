package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicGroupingService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Grouping provider adapter with a fake transport; no network. Synthetic text only. */
class OpenAiTopicGroupingAiTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final AtomicReference<String> sent = new AtomicReference<>();

    @Test void assignSendsTheGroupingPromptWithAStrictSchema() throws Exception {
        var ai = ai(200, envelope(Map.of("assign", List.of(Map.of("index", 0, "group", "G1")))));
        var result = ai.assign("Nhóm ứng viên:\n(chưa có)");
        assertTrue(result.succeeded());
        assertEquals("G1", result.items().getFirst().group());
        assertEquals(OpenAiTopicGroupingAi.GROUP_VERSION, result.version());
        JsonNode body = mapper.readTree(sent.get());
        assertFalse(body.path("store").asBoolean(true));
        assertTrue(body.path("response_format").path("json_schema").path("strict").asBoolean());
        assertEquals(TopicGroupingService.GROUP_INSTRUCTIONS, body.path("messages").path(0).path("content").asText());
    }

    @Test void mergeParsesPairsAndProblemsFail() {
        var ok = ai(200, envelope(Map.of("merge", List.of(Map.of("pair", 2, "name", "chuyện với mẹ chồng"))))).merge("p");
        assertEquals(2, ok.items().getFirst().pair());
        assertEquals(OpenAiTopicGroupingAi.MERGE_VERSION, ok.version());
        assertFalse(ai(500, "{}").merge("p").succeeded());
        assertFalse(ai(200, envelope(Map.of("merge", List.of(Map.of("pair", "x", "name", "y"))))).merge("p").succeeded());
        assertFalse(ai(200, envelope(Map.of("assign", List.of()))).merge("p").succeeded());
    }

    @Test void rejectedProviderOutputStillRecordsItsReportedTokens() {
        var failed = ai(200, envelope(Map.of("assign", "wrong shape"))).assign("p");
        assertFalse(failed.succeeded());
        assertEquals(10, failed.inputTokens());
        assertEquals(5, failed.outputTokens());
        assertTrue(failed.estimatedCostUsd().signum() > 0);
    }

    @Test void fadedCheckReturnsOneStrictAnswer() throws Exception {
        var ok = ai(200, envelope(Map.of("kind", "ROUTINE", "still_mentioned", false))).faded("Nhóm: bơi");
        assertTrue(ok.succeeded());
        assertEquals(List.of(new com.mylog.analysis.application.TopicGroupingAi.Faded("ROUTINE", false)), ok.items());
        assertEquals("jr-faded-v2", ok.version());
        JsonNode body = mapper.readTree(sent.get());
        assertEquals(com.mylog.analysis.application.FadedCheckPrompt.INSTRUCTIONS,
                body.path("messages").path(0).path("content").asText());
        assertFalse(body.path("store").asBoolean(true));
        assertFalse(ai(200, envelope(Map.of("kind", "MAYBE", "still_mentioned", false))).faded("p").succeeded());
        assertFalse(ai(200, envelope(Map.of("kind", "EVENT", "still_mentioned", "no"))).faded("p").succeeded());
        assertFalse(ai(429, "{}").faded("p").succeeded());
    }

    private OpenAiTopicGroupingAi ai(int status, String body) {
        return new OpenAiTopicGroupingAi("https://api.example.test/v1/chat/completions", "test-model", "key", 5000, mapper,
                BigDecimal.ONE, BigDecimal.ONE, (uri, key, timeout, json) -> {
                    sent.set(json);
                    return new OpenAiPatternExtractor.HttpTransport.Response(status, body);
                });
    }

    private String envelope(Object content) {
        return mapper.writeValueAsString(Map.of("choices", List.of(Map.of("finish_reason", "stop",
                        "message", Map.of("content", mapper.writeValueAsString(content)))),
                "usage", Map.of("prompt_tokens", 10, "completion_tokens", 5)));
    }
}
