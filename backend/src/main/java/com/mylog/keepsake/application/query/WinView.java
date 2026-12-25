package com.mylog.keepsake.application.query;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** {@code journalEntryId} is null once the linked entry is deleted. {@code source}: USER, or JOURNAL for a sentence found in it. */
public record WinView(UUID id, String text, LocalDate occurredOn, UUID journalEntryId, Instant createdAt,
                      Instant updatedAt, long version, String source) {}
