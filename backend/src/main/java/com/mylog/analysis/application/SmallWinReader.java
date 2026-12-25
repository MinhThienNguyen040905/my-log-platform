package com.mylog.analysis.application;

import java.math.BigDecimal;
import java.util.List;

/**
 * Finds sentences in one journal entry where the writer did something small that mattered (spec/16 UC-19).
 * Implementations never throw for provider problems; output is untrusted until {@link SmallWinQuotes} accepts it.
 */
public interface SmallWinReader {
    record Result(boolean succeeded, List<String> quotes, String provider, String model, int inputTokens,
                  int outputTokens, BigDecimal estimatedCostUsd) {
        public Result { quotes = quotes == null ? List.of() : List.copyOf(quotes); }
    }

    Result read(String title, String plainText);
}
