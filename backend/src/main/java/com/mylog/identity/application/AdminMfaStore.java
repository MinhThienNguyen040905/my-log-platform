package com.mylog.identity.application;

import com.mylog.platform.crypto.SensitiveDataCipher;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface AdminMfaStore {
    /** {@code secret} is null until the first setup is confirmed, {@code pending} while none is waiting. */
    record Factor(SensitiveDataCipher.Encrypted secret, long lastUsedStep,
                  SensitiveDataCipher.Encrypted pending, Instant pendingExpiresAt) {
        boolean enabled() { return secret != null; }
    }
    record Status(boolean enabled, Instant verifiedAt) {}

    Status status(UUID userId, UUID sessionId);
    /** Creates the row when missing and locks it, so that uses of one account's codes run one after another. */
    Factor lock(UUID userId);
    void savePending(UUID userId, SensitiveDataCipher.Encrypted secret, Instant expiresAt);
    /** Makes the pending secret the active one. Sessions that proved the previous one must prove the new one. */
    void activatePending(UUID userId, long usedStep, Instant now);
    void useStep(UUID userId, long step);
    void replaceRecoveryCodes(UUID userId, List<byte[]> hashes);
    boolean useRecoveryCode(UUID userId, byte[] hash, Instant now);
    int unusedRecoveryCodes(UUID userId);
    void verifySession(UUID userId, UUID sessionId, Instant now);
}
