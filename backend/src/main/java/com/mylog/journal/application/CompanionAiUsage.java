package com.mylog.journal.application;

import java.util.UUID;

/** Records what one companion provider call cost its user (spec 14-admin UC-31): numbers only, never the text. */
@FunctionalInterface
public interface CompanionAiUsage {
    void record(UUID userId, String model, int inputTokens, int outputTokens, long latencyMs, boolean succeeded);
}
