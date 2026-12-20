package com.mylog.identity.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AdminAccountStore {
    /** {@code plan} is the stored plan; the effective one depends on the time of reading (UC-30). */
    record Metadata(UUID id, String status, Instant createdAt, Instant lastLoginAt, long version, AccountPlan plan) {}
    List<Metadata> list(UUID beforeId, int limit);
    Optional<Metadata> get(UUID id);
    boolean changeStatus(UUID id, String expected, String next, Instant now);
    /** Sets the plan of a non-deleted account not being deleted; false when no such account. */
    boolean changePlan(UUID id, AccountPlan plan, Instant now);
    void revokeSessions(UUID id, Instant now);
    void audit(UUID actor, String action, UUID target, String reasonCode, Instant now);
}
