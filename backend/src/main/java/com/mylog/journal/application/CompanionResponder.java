package com.mylog.journal.application;

import com.mylog.journal.application.command.CompanionTurnCommand;
import com.mylog.journal.application.result.CompanionReply;

/**
 * Produces the companion's reply for a turn that has already passed the feature flag, quota,
 * consent and safety gates in {@code WritingSuggestionService}. Implementations never see a turn
 * that safety has flagged; see ADR-0004 for the port/adapter split this follows (template today,
 * an LLM adapter once approved).
 */
public interface CompanionResponder {
    /**
     * @throws CompanionAiLimitReachedException when an AI provider reports its daily allocation is used up;
     *         every other provider problem falls back to a template reply instead.
     */
    CompanionReply respond(CompanionTurnCommand command);

    /** Whether {@code OPEN}/{@code FREE_TEXT} turns call an AI provider and so count against the daily limit. */
    default boolean generatesWithAi() {
        return false;
    }
}
