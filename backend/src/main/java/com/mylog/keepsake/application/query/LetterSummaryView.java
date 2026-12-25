package com.mylog.keepsake.application.query;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** What a closed envelope shows. It never carries the letter's text. */
public record LetterSummaryView(UUID id, String title, LocalDate openOn, String state, boolean showDueCard,
                                Instant createdAt, Instant openedAt, long version) {}
