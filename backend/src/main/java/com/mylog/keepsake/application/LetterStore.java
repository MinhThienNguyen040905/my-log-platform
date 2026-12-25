package com.mylog.keepsake.application;

import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface LetterStore {
    record Letter(UUID id, UUID userId, Encrypted title, Encrypted body, LocalDate openOn, Instant openedAt,
                  boolean dueCardDismissed, Instant createdAt, Instant updatedAt, long version) {}

    void create(Letter letter);
    long count(UUID userId);
    List<Letter> list(UUID userId);
    Optional<Instant> firstCreatedAt(UUID userId);
    Optional<Letter> find(UUID userId, UUID id);
    boolean update(Letter letter, long expectedVersion);
    /** Keeps the first opening time and leaves the version alone: opening is not an edit. */
    void markOpened(UUID userId, UUID id, Instant at);
    boolean dismissDueCard(UUID userId, UUID id);
    boolean delete(UUID userId, UUID id);
    /** Empty until the user changes the default. */
    Optional<Boolean> dueCardEnabled(UUID userId);
    void saveDueCardEnabled(UUID userId, boolean enabled, Instant at);
}
