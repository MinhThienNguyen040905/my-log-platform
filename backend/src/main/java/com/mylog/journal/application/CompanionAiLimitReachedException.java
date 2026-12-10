package com.mylog.journal.application;

/**
 * Thrown by a {@link CompanionResponder} when the AI provider's daily allocation is used up, so the turn
 * ends as {@code DAILY_LIMIT} instead of silently falling back to a template (spec 10-companion §3b).
 */
public class CompanionAiLimitReachedException extends RuntimeException {
    public CompanionAiLimitReachedException() {
        super(null, null, false, false);
    }
}
