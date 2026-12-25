package com.mylog.analysis.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Records one provider call: counts and cost, never content. */
public interface AiUsageLog {
    record Call(UUID userId, String operation, String provider, String model, int inputTokens, int outputTokens,
                BigDecimal estimatedCostUsd, long latencyMs, boolean succeeded, Instant at) {}

    void record(Call call);
}
