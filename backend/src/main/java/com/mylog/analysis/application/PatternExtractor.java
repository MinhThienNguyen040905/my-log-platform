package com.mylog.analysis.application;

import java.math.BigDecimal;
import java.util.List;

/**
 * Reads one journal entry and returns the sentences that match a {@link ThinkingPatternTaxonomy} code
 * ({@link #extract}) or, for the reflection journey, the same signals plus the entry's topics and mood
 * ({@link #read}, spec/15 §3, one provider call per entry). Implementations never throw for provider problems:
 * they return {@link Result#failed} so the caller can record usage and move on. Output is untrusted until
 * {@link PatternSignalValidator} and {@link TopicValidator} accept it.
 */
public interface PatternExtractor {
    record Signal(String code, BigDecimal confidence, String quote) {}

    /** A topic of the entry: a short noun phrase, the mood around it in this entry (-2..2) and a quote. */
    record Topic(String subject, Integer valence, String quote) {}

    /**
     * {@code topics} and {@code entryValence} are only filled by {@link #read}; {@code entryValence} is the
     * whole entry's mood (-2..2), unvalidated.
     */
    record Result(boolean succeeded, List<Signal> signals, List<Topic> topics, Integer entryValence, String provider,
                  String model, String version, int inputTokens, int outputTokens, BigDecimal estimatedCostUsd) {
        public Result {
            signals = signals == null ? List.of() : List.copyOf(signals);
            topics = topics == null ? List.of() : List.copyOf(topics);
        }

        public Result(boolean succeeded, List<Signal> signals, String provider, String model, String version,
                      int inputTokens, int outputTokens, BigDecimal estimatedCostUsd) {
            this(succeeded, signals, List.of(), null, provider, model, version, inputTokens, outputTokens,
                    estimatedCostUsd);
        }

        public static Result failed(String provider, String model, String version) {
            return new Result(false, List.of(), provider, model, version, 0, 0, BigDecimal.ZERO);
        }
    }

    Result extract(String title, String plainText);

    /** Thinking-pattern signals, topics and entry mood in one call (reader version {@code jr-read-v1}). */
    Result read(String title, String plainText);
}
