package com.mylog.safety.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AdminSafetyResourceStore {
    /** Newest change first; every status when {@code status} is null. */
    List<Resource> list(String status);
    /** The row stays locked until the transaction ends. */
    Optional<Resource> locked(UUID id);
    boolean hasPendingReplacement(UUID id);
    void add(Resource resource, UUID createdBy);
    void update(Resource resource);
    void approve(Resource resource, UUID approvedBy);
    void audit(UUID actor, String action, UUID resourceId, String reasonCode, Instant now);

    record Content(String resourceType, String name, String contactValue, String description, String sourceUrl) {}

    record Resource(UUID id, Content content, String locale, String countryCode, String status, int version,
                    UUID replacesId, Instant verifiedAt, Instant createdAt, Instant updatedAt) {
        Resource with(Content next, Instant now) {
            return new Resource(id, next, locale, countryCode, status, version, replacesId, verifiedAt, createdAt, now);
        }
        Resource with(String nextStatus, Instant nextVerifiedAt, Instant now) {
            return new Resource(id, content, locale, countryCode, nextStatus, version, replacesId, nextVerifiedAt,
                    createdAt, now);
        }
    }
}
