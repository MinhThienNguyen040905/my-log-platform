package com.mylog.user.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProfileAvatarAssetStore {
    record Asset(UUID id, UUID userId, String publicId, String state, int attempts, Instant availableAt) {}
    void stage(UUID id, UUID userId, String publicId, Instant now, Instant expiresAt);
    boolean activate(UUID userId, UUID id, Instant now);
    Optional<Asset> findOwnedActive(UUID userId, UUID id);
    void queueDelete(UUID userId, UUID id, Instant availableAt);
    Optional<Asset> claim(Instant now);
    void complete(UUID id, int attempt);
    void retry(UUID id, int attempt, Instant availableAt);
    List<Asset> listOwned(UUID userId);
    void removeOwned(UUID userId, UUID id);
}
