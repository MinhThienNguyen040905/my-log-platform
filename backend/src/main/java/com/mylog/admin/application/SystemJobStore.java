package com.mylog.admin.application;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Background work other than AI jobs, as metadata only (UC-25). */
public interface SystemJobStore {
    enum Type { EXPORT, REPORT, DELETION, OUTBOX, ASSET_FILE }
    enum State { SCHEDULED, WAITING, RUNNING, RETRYING, STUCK, FAILED, DONE, CANCELLED }
    /** {@code nextRunAt} is set only while the job still waits for a run and is not stuck. */
    record Job(UUID id, Type type, UUID userId, State state, int attempt, String errorCode,
               Instant createdAt, Instant nextRunAt) {}
    /**
     * {@code overdueBefore}: unfinished work due earlier is stuck. {@code failedSince}: a final failure needs attention
     * only from this time on.
     */
    record Limits(Instant overdueBefore, Instant failedSince, int stuckAttempts) {}

    /** Newest first. {@code type} and {@code state} may be null; {@code attentionOnly} keeps stuck and recently failed. */
    List<Job> list(Type type, State state, boolean attentionOnly, UUID beforeId, int limit, Limits limits);
    long countAttention(Limits limits);
}
