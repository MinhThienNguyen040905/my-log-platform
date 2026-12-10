package com.mylog.journal.application;

import java.util.UUID;

/**
 * Per-user daily allowance of AI-generated companion turns (spec 10-companion §3b). The day is the
 * UTC calendar day, so it resets together with the provider's own daily allocation.
 */
public interface CompanionAiQuota {
    /** Records one AI turn for today and returns {@code false} once the user is over the daily limit. */
    boolean tryConsume(UUID userId);
}
