package com.mylog.identity.application;

import com.mylog.platform.crypto.SensitiveDataCipher;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface IdentityStore {
    record Account(UUID id, byte[] emailHash, SensitiveDataCipher.Encrypted email, String passwordHash,
                   String status, int failedLogins, Instant lockedUntil, long version, Instant emailVerifiedAt) {}
    record PendingRegistration(UUID id, byte[] emailHash, SensitiveDataCipher.Encrypted email,
                               String passwordHash, String timezone, String locale,
                               String termsVersion, String privacyVersion,
                               byte[] tokenHash, byte[] codeHash, Instant expiresAt,
                               Instant codeExpiresAt, int codeFailedAttempts) {}
    record Session(UUID id, UUID userId, UUID familyId, byte[] tokenHash, Instant expiresAt,
                   Instant revokedAt, Instant createdAt, Instant lastUsedAt, String deviceName) {}

    void createAccount(Account account, Instant now);
    void savePendingRegistration(PendingRegistration registration, Instant now);
    Optional<PendingRegistration> pendingByEmailHashForUpdate(byte[] hash);
    Optional<PendingRegistration> pendingByTokenHashForUpdate(byte[] hash);
    void updatePendingChallenge(UUID id, byte[] tokenHash, byte[] codeHash,
                                Instant expiresAt, Instant codeExpiresAt, Instant now);
    void recordPendingCodeFailure(UUID id);
    void deletePendingRegistration(UUID id);
    Optional<Account> accountByEmailHash(byte[] hash);
    Optional<Account> accountByEmailHashForUpdate(byte[] hash);
    Optional<Account> accountById(UUID id);
    void setLoginFailure(UUID userId, int failedAttempts, Instant lockedUntil, Instant now);
    void setLoginSuccess(UUID userId, Instant now);
    void setStatus(UUID userId, String status, Instant now);
    /**
     * Cancels a deletion request that is still waiting and makes the account ACTIVE again (UC-23). False when there is
     * none, or when its waiting time is over: the account is then being deleted and stays closed.
     */
    default boolean cancelDeletion(UUID userId, Instant now) { return false; }
    void changePassword(UUID userId, String hash, Instant now);
    void clearPassword(UUID userId, Instant now);
    void assignUserRole(UUID userId, Instant now);
    List<String> roles(UUID userId);
    List<String> permissions(UUID userId);
    void createSession(Session session);
    Optional<Session> sessionForCurrentToken(byte[] tokenHash);
    Optional<Session> sessionForUsedToken(byte[] tokenHash);
    Optional<Session> sessionById(UUID sessionId);
    List<Session> sessions(UUID userId);
    List<Session> allSessions(UUID userId);
    void rotate(UUID sessionId, byte[] oldHash, byte[] newHash, Instant expiresAt, Instant now);
    void revokeFamily(UUID familyId, String reason, Instant now);
    void revokeSession(UUID userId, UUID sessionId, String reason, Instant now);
    void revokeOtherSessions(UUID userId, UUID except, Instant now);
    void revokeAllSessions(UUID userId, String reason, Instant now);
    void createActionToken(UUID id, UUID userId, byte[] hash, byte[] codeHash, String purpose,
                           Instant expiresAt, Instant codeExpiresAt, Instant now);
    default void revokeExistingActionTokens(UUID userId, String purpose, Instant now) {}
    Optional<UUID> consumeActionToken(byte[] hash, String purpose, Instant now);
    default Optional<UUID> consumeActionCode(UUID userId, byte[] codeHash, String purpose, Instant now) { return Optional.empty(); }
    default void recordActionCodeFailure(UUID userId, String purpose, Instant now) {}
    boolean actionTokenAlreadyConsumed(byte[] hash, String purpose);
    default void setEmailVerified(UUID userId, Instant now) {}
    boolean recordRateLimit(byte[] subjectHash, Instant now, int maxAttempts, long windowSeconds);
    default boolean isRateLimited(byte[] subjectHash, Instant now, int maxAttempts, long windowSeconds) { return false; }
    default void clearRateLimit(byte[] subjectHash) {}
    default boolean sessionBelongsToUser(UUID sessionId, UUID userId) { return true; }
    default boolean hasPassword(UUID userId) { return true; }
    /** The stored plan (UC-30); FREE when the user is unknown. */
    default AccountPlan plan(UUID userId) { return AccountPlan.FREE_PLAN; }
    void audit(UUID actorId, String action, UUID targetId, Instant now);
    void purgeExpired(Instant now);

    // OAuth Support
    Optional<UUID> findUserIdByOAuth(String provider, String providerUserId);
    void linkOAuthIdentity(UUID userId, String provider, String providerUserId, Instant now);
    void createOAuthAccount(Account account, String provider, String providerUserId, Instant now);
    void reclaimUnverifiedAccountForOAuth(UUID userId, String provider, Instant now);
}
