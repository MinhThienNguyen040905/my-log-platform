package com.mylog.analysis.application;

import java.math.BigDecimal;
import java.util.List;

/**
 * Provider calls of the journey after reading (spec/15 §3, §4): assigning new topics to candidate groups
 * ({@code jr-group-v2}), deciding which group pairs are one story ({@code jr-merge-v3}) and the FADED check
 * ({@code jr-faded-v2}). The prompt text is
 * built by the application from topics, short quotes, local group codes and relative day numbers only; never
 * IDs, email or dates. Implementations never throw for provider problems.
 */
public interface TopicGroupingAi {
    /** {@code group}: a candidate code such as {@code G3}, or {@code new:<name>}. */
    record Assignment(int index, String group) {}

    record Merge(int pair, String name) {}

    /** {@code kind}: ROUTINE or EVENT (spec/15 §4, {@link FadedCheckPrompt}). */
    record Faded(String kind, boolean stillMentioned) {}

    record Result<T>(boolean succeeded, List<T> items, String provider, String model, String version,
                     int inputTokens, int outputTokens, BigDecimal estimatedCostUsd) {
        public Result {
            items = items == null ? List.of() : List.copyOf(items);
        }

        public static <T> Result<T> failed(String provider, String model, String version) {
            return new Result<>(false, List.of(), provider, model, version, 0, 0, BigDecimal.ZERO);
        }
    }

    Result<Assignment> assign(String prompt);

    Result<Merge> merge(String prompt);

    /** The FADED check; a successful result has exactly one item. */
    Result<Faded> faded(String prompt);
}
