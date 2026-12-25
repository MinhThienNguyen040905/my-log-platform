package com.mylog.keepsake.application.query;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** {@code journalEntryId} is null once the linked entry is deleted. */
public record WinView(UUID id, String text, LocalDate occurredOn, UUID journalEntryId, Instant createdAt,
                      Instant updatedAt, long version) {}
