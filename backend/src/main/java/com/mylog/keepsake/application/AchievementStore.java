package com.mylog.keepsake.application;

import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface AchievementStore {
    record Earned(String code, LocalDate earnedOn) {}
    /** {@code text} is null while nothing is written; the version is 0 until the first save. */
    record Motivation(Encrypted text, long version) {}

    /** False when it was recorded before; the first day is kept. */
    boolean record(UUID userId, String code, LocalDate earnedOn, Instant at);
    /** Newest first. */
    List<Earned> list(UUID userId);
    Motivation motivation(UUID userId);
    /** False when {@code expectedVersion} is stale. A null text clears it. */
    boolean saveMotivation(UUID userId, Encrypted text, long expectedVersion, Instant at);
}
