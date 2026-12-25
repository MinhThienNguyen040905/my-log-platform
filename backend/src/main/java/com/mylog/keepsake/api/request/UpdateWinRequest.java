package com.mylog.keepsake.api.request;

import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.UUID;

/** Omitted fields stay as they are; {@code unlinkEntry: true} removes the link to the journal entry. */
public record UpdateWinRequest(@Size(max = 500) String text, LocalDate occurredOn, UUID journalEntryId,
                               Boolean unlinkEntry) {}
