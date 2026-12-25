package com.mylog.keepsake.application;

import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WinStore {
    record Win(UUID id, UUID userId, Encrypted text, LocalDate occurredOn, UUID journalEntryId, Instant createdAt,
               Instant updatedAt, long version) {}

    void create(Win win);
    long count(UUID userId);
    /** Newest day first, starting after the given position; both position values are null for the first page. */
    List<Win> list(UUID userId, LocalDate afterDay, UUID afterId, int limit);
    /** When each note was written, oldest first. */
    List<Instant> createdTimes(UUID userId);
    Optional<Win> find(UUID userId, UUID id);
    boolean update(Win win, long expectedVersion);
    boolean delete(UUID userId, UUID id);
}
