package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.LetterSummaryView;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record LetterSummaryResponse(UUID id, String title, LocalDate openOn, String state, boolean showDueCard,
                                    Instant createdAt, Instant openedAt, long version) {
    public static LetterSummaryResponse from(LetterSummaryView view) {
        return new LetterSummaryResponse(view.id(), view.title(), view.openOn(), view.state(), view.showDueCard(),
                view.createdAt(), view.openedAt(), view.version());
    }
}
