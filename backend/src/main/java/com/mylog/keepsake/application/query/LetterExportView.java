package com.mylog.keepsake.application.query;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record LetterExportView(UUID id, String title, String body, LocalDate openOn, Instant openedAt,
                               Instant createdAt, Instant updatedAt) {}
