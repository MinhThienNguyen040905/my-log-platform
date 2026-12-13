package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicEmbedder;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Ollama bge-m3 adapter with a fake transport; no network. Synthetic text only. */
class OllamaTopicEmbedderTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final List<String> sent = new ArrayList<>();

    @Test void batchesTextsAndParsesVectors() {
        var embedder = embedder(200, null);
        List<String> texts = new ArrayList<>();
        for (int i = 0; i < 40; i++) texts.add("chủ đề " + i);
        var vectors = embedder.embed(texts);
        assertEquals(40, vectors.size());
        assertEquals(TopicEmbedder.DIMENSIONS, vectors.getFirst().length);
        assertEquals(2, sent.size(), "32 per request");
        assertTrue(sent.getFirst().contains("\"model\":\"bge-m3\""));
    }

    @Test void providerProblemsReturnNull() {
        assertNull(embedder(500, null).embed(List.of("a")));
        assertNull(embedder(200, "{\"embeddings\":[[0.1,0.2]]}").embed(List.of("a")), "wrong dimensions");
        assertNull(embedder(200, "not json").embed(List.of("a")));
    }

    @Test void onlyInternalPlainHttpIsAccepted() {
        new OllamaTopicEmbedder("http://ollama:11434", "bge-m3", 5000, mapper, (u, t, b) -> null);
        new OllamaTopicEmbedder("http://localhost:11434/", "bge-m3", 5000, mapper, (u, t, b) -> null);
        assertThrows(IllegalArgumentException.class,
                () -> new OllamaTopicEmbedder("http://embed.example.com", "bge-m3", 5000, mapper, (u, t, b) -> null));
        assertThrows(IllegalArgumentException.class,
                () -> new OllamaTopicEmbedder("https://user:pw@embed.example.com", "bge-m3", 5000, mapper, (u, t, b) -> null));
    }

    private OllamaTopicEmbedder embedder(int status, String fixedBody) {
        return new OllamaTopicEmbedder("http://ollama:11434", "bge-m3", 5000, mapper, (uri, timeout, json) -> {
            sent.add(json);
            if (fixedBody != null || status != 200) return new OllamaTopicEmbedder.HttpTransport.Response(status, fixedBody);
            int n = mapper.readTree(json).path("input").size();
            List<List<Double>> vectors = new ArrayList<>();
            for (int i = 0; i < n; i++) vectors.add(Collections.nCopies(TopicEmbedder.DIMENSIONS, 0.01));
            assertEquals("/api/embed", uri.getPath());
            return new OllamaTopicEmbedder.HttpTransport.Response(200, mapper.writeValueAsString(Map.of("embeddings", vectors)));
        });
    }
}
