package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.SmallWinQuotes;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/** Adapter with a fake transport, the synthetic evaluation set, and an opt-in live run over that set. */
class OpenAiSmallWinReaderTest {
    record Sample(String id, String text, List<String> accept) {}

    private final ObjectMapper mapper = new ObjectMapper();
    private final AtomicReference<String> sent = new AtomicReference<>();

    @Test void sendsOnlyTitleAndTextAndReadsQuotes() {
        var result = reader(200, "stop", "{\"quotes\":[\"Mình đã gọi cho mẹ.\"]}").read("Tối", "Mình đã gọi cho mẹ.");
        assertTrue(result.succeeded());
        assertEquals(List.of("Mình đã gọi cho mẹ."), result.quotes());
        assertEquals(0, new BigDecimal("0.000140").compareTo(result.estimatedCostUsd()));
        JsonNode body = mapper.readTree(sent.get());
        assertFalse(body.path("store").asBoolean(true));
        assertEquals(Map.of("title", "Tối", "journalText", "Mình đã gọi cho mẹ."),
                mapper.readValue(body.path("messages").path(1).path("content").asText(), Map.class));
    }

    @Test void everyProviderProblemIsAFailedResult() {
        assertFalse(reader(500, "stop", "{\"quotes\":[]}").read("", "a").succeeded());
        assertFalse(reader(200, "length", "{\"quotes\":[]}").read("", "a").succeeded());
        assertFalse(reader(200, "stop", "{\"quotes\":[1]}").read("", "a").succeeded());
        assertFalse(reader(200, "stop", "không phải json").read("", "a").succeeded());
    }

    @Test void configurationRefusesSharedEnvironments() {
        var config = new SmallWinReaderConfiguration();
        for (String profile : List.of("staging", "prod", "test")) {
            var env = new MockEnvironment();
            env.setActiveProfiles(profile);
            assertThrows(IllegalStateException.class, () -> config.smallWinReader(env, mapper, "openai", "https://example.test", "m", "k",
                    2000, BigDecimal.ZERO, BigDecimal.ZERO), profile);
        }
    }

    @Test void everyExpectedSentenceOfTheEvaluationSetIsInItsEntry() throws Exception {
        for (Sample sample : samples())
            for (String sentence : sample.accept())
                assertEquals(sentence, SmallWinQuotes.firstSentence(List.of(sentence), sample.text()).orElse(null), sample.id());
    }

    /** Prints ids and counts only. Needs MYLOG_SMALL_WINS_LIVE_EVAL=true and MYLOG_PATTERNS_AI_MODEL / _API_KEY. */
    @Test @EnabledIfEnvironmentVariable(named = "MYLOG_SMALL_WINS_LIVE_EVAL", matches = "true")
    void liveEvaluation() throws Exception {
        var env = System.getenv();
        var reader = new OpenAiSmallWinReader(env.getOrDefault("MYLOG_PATTERNS_AI_ENDPOINT", "https://api.openai.com/v1/chat/completions"),
                env.get("MYLOG_PATTERNS_AI_MODEL"), env.get("MYLOG_PATTERNS_AI_API_KEY"), 30000, mapper, BigDecimal.ZERO, BigDecimal.ZERO,
                OpenAiPatternExtractor.defaultTransport(HttpClient.newHttpClient()));
        List<String> wrong = new ArrayList<>(), missed = new ArrayList<>(), failed = new ArrayList<>();
        int found = 0;
        for (Sample sample : samples()) {
            var result = reader.read("", sample.text());
            if (!result.succeeded()) { failed.add(sample.id()); continue; }
            var sentence = SmallWinQuotes.firstSentence(result.quotes(), sample.text());
            if (sentence.isEmpty()) { if (!sample.accept().isEmpty()) missed.add(sample.id()); }
            else if (sample.accept().contains(sentence.get())) found++;
            else wrong.add(sample.id());
        }
        System.out.printf("small-wins eval-v1: found=%d missed=%s wrong=%s failed=%s%n", found, missed, wrong, failed);
        assertTrue(failed.isEmpty(), "provider failures");
        assertTrue(wrong.isEmpty(), "sentences that must not be shown");
    }

    private List<Sample> samples() throws Exception {
        try (var in = getClass().getResourceAsStream("/small-wins/eval-v1.jsonl")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().map(line -> mapper.readValue(line, Sample.class)).toList();
        }
    }

    private OpenAiSmallWinReader reader(int status, String finish, String content) {
        String envelope = mapper.writeValueAsString(Map.of("usage", Map.of("prompt_tokens", 100, "completion_tokens", 20),
                "choices", List.of(Map.of("finish_reason", finish, "message", Map.of("content", content)))));
        return new OpenAiSmallWinReader("https://example.test/v1", "model", "key", 2000, mapper, BigDecimal.ONE, new BigDecimal("2"),
                (uri, key, timeout, body) -> { sent.set(body); return new OpenAiPatternExtractor.HttpTransport.Response(status, envelope); });
    }
}
