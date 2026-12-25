package com.mylog.analysis.application;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;

/** One provider call for one entry. The caller checks consent and safety; do not call it inside a transaction. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class SmallWinReadingService {
    /** {@code sentence}: a sentence of the entry, or null when nothing was found or the call failed. */
    public record Reading(boolean succeeded, String sentence) {}

    private final ObjectProvider<SmallWinReader> reader;
    private final AiUsageLog usage;
    private final Clock clock;

    public SmallWinReadingService(ObjectProvider<SmallWinReader> reader, AiUsageLog usage, Clock clock) {
        this.reader = reader;
        this.usage = usage;
        this.clock = clock;
    }

    public boolean available() { return reader.getIfAvailable() != null; }

    public Reading read(UUID userId, String title, String plainText) {
        long started = System.nanoTime();
        var result = reader.getObject().read(title, plainText);
        usage.record(new AiUsageLog.Call(userId, "SMALL_WIN_READING", result.provider(), result.model(), result.inputTokens(),
                result.outputTokens(), result.estimatedCostUsd(), Duration.ofNanos(System.nanoTime() - started).toMillis(),
                result.succeeded(), clock.instant()));
        if (!result.succeeded()) return new Reading(false, null);
        return new Reading(true, SmallWinQuotes.firstSentence(result.quotes(), plainText).orElse(null));
    }
}
