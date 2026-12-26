package com.mylog.user.application;

import com.mylog.user.application.query.DeletionView;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Cancelling belongs to sign-in: see {@code IdentityStore.cancelDeletion}. */
public interface DeletionStore {
    DeletionView create(UUID id, UUID userId, byte[] subjectHash, Instant now, Instant scheduledFor);
    /** Locks the active admins, so two of them leaving at the same moment cannot both pass. */
    boolean isLastActiveAdmin(UUID userId, Instant now);
    Optional<Work> claim(Instant now);
    void complete(UUID id, Instant now);
    void fail(UUID id, String errorCode, Instant retryAt);
    void purgeAudit(Instant cutoff);
    record Work(UUID id, UUID userId, int attempt) {}
}
