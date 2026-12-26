package com.mylog.journal.application;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * Image files that must leave storage. Whoever deletes {@code journal_assets} rows, directly or through a cascade,
 * calls one of the {@code add} methods first in the same transaction: afterwards nothing else knows the file exists.
 */
public interface AssetDeletionQueue {
    void addAsset(UUID assetId, Instant now);
    /** Every file of the user, also of images removed earlier. */
    void addAllOf(UUID userId, Instant now);
    /** Images removed before {@code cutoff}, and every image of entries deleted before it. */
    void addRemovedBefore(Instant cutoff, Instant now);

    Optional<Work> claim(Instant now);
    void done(Work work);
    void retry(Work work, Instant at);

    record Work(UUID id, String publicId, String assetType, String deliveryType, int attempt) {}
}
