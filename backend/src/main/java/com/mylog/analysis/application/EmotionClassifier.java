package com.mylog.analysis.application;

import java.util.List;

/**
 * Internal emotion classifier (spec 05 §5, ADR-0012). When enabled, journal analysis takes emotions only from
 * here and ignores the provider's emotions. {@code NEUTRAL} is never returned.
 */
public interface EmotionClassifier {
    EmotionClassifier DISABLED = new EmotionClassifier() {
        @Override public boolean enabled() { return false; }
        @Override public Result classify(String text) { throw new UnavailableException(); }
    };

    boolean enabled();

    /** @throws UnavailableException on failure, timeout or a response that breaks the contract (transient). */
    Result classify(String text);

    record Result(List<JournalAnalyzer.ScoredCode> emotions, String modelVersion) {}

    /** Carries no message: the cause may hold journal text or a raw response. */
    final class UnavailableException extends RuntimeException {
        public UnavailableException() { super(null, null, false, false); }
    }
}
