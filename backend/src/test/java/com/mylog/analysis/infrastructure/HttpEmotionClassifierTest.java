package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.EmotionClassifier;
import com.mylog.analysis.application.JournalAnalyzer;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

class HttpEmotionClassifierTest {
    private HttpServer server;
    private final AtomicReference<String> body = new AtomicReference<>();
    private final AtomicReference<String> authorization = new AtomicReference<>();

    @AfterEach void stop() {
        if (server != null) server.stop(0);
    }

    private HttpEmotionClassifier serve(int status, String response) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/classify", exchange -> {
            authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        return new HttpEmotionClassifier("http://127.0.0.1:" + server.getAddress().getPort() + "/classify",
                "test-secret", 2000);
    }

    @Test void sendsOnlyTextWithTokenAndParsesVersionedEmotions() throws Exception {
        var classifier = serve(200, """
                {"emotions":[{"code":"JOY","score":0.912345678},{"code":"HOPE","score":0.5}],"version":"xlmr-v2-int8"}
                """);
        EmotionClassifier.Result result = classifier.classify("Synthetic happy text");
        assertTrue(classifier.enabled());
        assertEquals("xlmr-v2-int8", result.modelVersion());
        assertEquals(List.of(new JournalAnalyzer.ScoredCode("JOY", new BigDecimal("0.91235")),
                new JournalAnalyzer.ScoredCode("HOPE", new BigDecimal("0.50000"))), result.emotions());
        assertEquals("Bearer test-secret", authorization.get());
        assertEquals("{\"text\":\"Synthetic happy text\"}", body.get());
    }

    @Test void emptyEmotionsAreValid() throws Exception {
        var result = serve(200, "{\"emotions\":[],\"version\":\"v1\"}").classify("Synthetic plain day");
        assertEquals(List.of(), result.emotions());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"emotions\":[{\"code\":\"NEUTRAL\",\"score\":0.9}],\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"TIRED\",\"score\":0.9}],\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":0.9},{\"code\":\"JOY\",\"score\":0.8}],\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":1.2}],\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":-0.1}],\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":\"0.9\"}],\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":0.9}],\"version\":\"bad version!\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":0.9}]}",
            "{\"version\":\"v1\"}",
            "{\"emotions\":[{\"code\":\"JOY\",\"score\":0.9},{\"code\":\"SADNESS\",\"score\":0.9},"
                    + "{\"code\":\"ANGER\",\"score\":0.9},{\"code\":\"FEAR\",\"score\":0.9},"
                    + "{\"code\":\"CALM\",\"score\":0.9},{\"code\":\"HOPE\",\"score\":0.9}],\"version\":\"v1\"}",
            "not json"})
    void contractViolationIsUnavailable(String response) throws Exception {
        var classifier = serve(200, response);
        assertThrows(EmotionClassifier.UnavailableException.class, () -> classifier.classify("Synthetic text"));
    }

    @Test void nonOkStatusIsUnavailable() throws Exception {
        var classifier = serve(401, "{\"detail\":\"Unauthorized\"}");
        assertThrows(EmotionClassifier.UnavailableException.class, () -> classifier.classify("Synthetic text"));
    }

    @Test void unreachableServiceIsUnavailableWithoutMessage() {
        var classifier = new HttpEmotionClassifier("http://127.0.0.1:1/classify", "test-secret", 500);
        var error = assertThrows(EmotionClassifier.UnavailableException.class,
                () -> classifier.classify("Synthetic secret text"));
        assertNull(error.getMessage());
        assertNull(error.getCause());
    }

    @Test void rejectsUnsafeConfiguration() {
        assertThrows(IllegalArgumentException.class,
                () -> new HttpEmotionClassifier("http://example.com/classify", "token", 2000));
        assertThrows(IllegalArgumentException.class,
                () -> new HttpEmotionClassifier("https://example.com/classify", " ", 2000));
        assertThrows(IllegalArgumentException.class,
                () -> new HttpEmotionClassifier("https://example.com/classify", "token", 50));
        assertThrows(IllegalArgumentException.class,
                () -> new HttpEmotionClassifier("https://user:pw@example.com/classify", "token", 2000));
    }

    @Test void configurationWithoutUrlIsDisabled() {
        var configuration = new EmotionClassifierConfiguration();
        assertFalse(configuration.emotionClassifier("", "", 3000).enabled());
        assertTrue(configuration.emotionClassifier("https://emotion.internal/classify", "t", 3000).enabled());
    }
}
