package com.mylog.insight.application;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/**
 * {@code ai_jobs} rows of type {@code JOURNEY_NIGHTLY} (spec/15 §7.1): one per user and local date
 * ({@code idempotency_key = journey:<userId>:<date>}), claimed with a lease and {@code SKIP LOCKED}. The payload
 * holds the date only.
 */
public interface JourneyJobStore {
    String JOB_TYPE = "JOURNEY_NIGHTLY";

    record Claimed(UUID jobId, UUID userId, LocalDate date, Instant createdAt) {}

    /** When the user's last nightly job was queued, if ever. */
    Optional<Instant> lastQueued(UUID userId);

    /** An entry saved, edited or deleted after {@code since}; with {@code since} null, any entry at all. */
    boolean entriesChangedSince(UUID userId, Instant since);

    /** A live card of any type (its numbers slide with the days; a running plan is followed up nightly). */
    boolean hasLiveCards(UUID userId);

    /** False when the job of that user and date already exists. */
    boolean enqueue(UUID userId, LocalDate date, Instant now);

    Optional<Claimed> claim(String workerId, Instant now);

    /** {@code errorCode} null on success; otherwise a final non-retried outcome such as STALE. */
    void complete(UUID jobId, String workerId, String errorCode, Instant now);

    /** Retry later with backoff, or DEAD after the last attempt. */
    void fail(UUID jobId, String workerId, Instant now);
}
