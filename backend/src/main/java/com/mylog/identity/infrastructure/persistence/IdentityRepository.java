package com.mylog.identity.infrastructure.persistence;

import com.mylog.identity.infrastructure.persistence.entity.AuditLog;
import com.mylog.identity.infrastructure.persistence.entity.AuthActionToken;
import com.mylog.identity.infrastructure.persistence.entity.AuthRateLimit;
import com.mylog.identity.infrastructure.persistence.entity.AuthRefreshHistory;
import com.mylog.identity.infrastructure.persistence.entity.AuthSession;
import com.mylog.identity.infrastructure.persistence.entity.Permission;
import com.mylog.identity.infrastructure.persistence.entity.PendingRegistrationEntity;
import com.mylog.identity.infrastructure.persistence.entity.Role;
import com.mylog.identity.infrastructure.persistence.entity.RolePermission;
import com.mylog.identity.infrastructure.persistence.entity.User;
import com.mylog.identity.infrastructure.persistence.entity.UserRole;
import com.mylog.identity.infrastructure.persistence.entity.UserOAuthIdentity;

import com.mylog.identity.application.AccountPlan;
import com.mylog.identity.application.IdentityStore;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class IdentityRepository implements IdentityStore {
    private final EntityManager entityManager;
    private final IdGenerator ids;
    private final Clock clock;

    IdentityRepository(EntityManager entityManager, IdGenerator ids, Clock clock) {
        this.entityManager = entityManager;
        this.ids = ids;
        this.clock = clock;
    }

    @Override public void createAccount(Account account, Instant now) {
        User user = new User();
        user.id = account.id();
        user.emailLookupHash = account.emailHash();
        user.encryptedEmail = account.email().ciphertext();
        user.emailIv = account.email().iv();
        user.emailWrappedKey = account.email().wrappedKey();
        user.emailKeyVersion = account.email().keyVersion();
        user.passwordHash = account.passwordHash();
        user.authProvider = "LOCAL";
        user.status = account.status();
        user.emailVerifiedAt = now;
        user.createdAt = now;
        user.updatedAt = now;
        entityManager.persist(user);
        entityManager.flush();
    }

    @Override public void savePendingRegistration(IdentityStore.PendingRegistration registration, Instant now) {
        PendingRegistrationEntity row = entityManager.find(PendingRegistrationEntity.class, registration.id());
        boolean newRegistration = row == null;
        if (newRegistration) {
            row = new PendingRegistrationEntity();
            row.id = registration.id();
            row.createdAt = now;
        }
        row.emailLookupHash = registration.emailHash();
        row.encryptedEmail = registration.email().ciphertext();
        row.emailIv = registration.email().iv();
        row.emailWrappedKey = registration.email().wrappedKey();
        row.emailKeyVersion = registration.email().keyVersion();
        row.passwordHash = registration.passwordHash();
        row.timezone = registration.timezone();
        row.locale = registration.locale();
        row.termsVersion = registration.termsVersion();
        row.privacyVersion = registration.privacyVersion();
        row.tokenHash = registration.tokenHash();
        row.codeHash = registration.codeHash();
        row.expiresAt = registration.expiresAt();
        row.codeExpiresAt = registration.codeExpiresAt();
        row.codeFailedAttempts = 0;
        row.updatedAt = now;
        if (newRegistration) entityManager.persist(row);
        entityManager.flush();
    }

    @Override public Optional<IdentityStore.PendingRegistration> pendingByEmailHashForUpdate(byte[] hash) {
        return entityManager.createQuery("select p from PendingRegistrationEntity p where p.emailLookupHash=:hash",
                PendingRegistrationEntity.class).setParameter("hash", hash).setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream().findFirst().map(this::pending);
    }

    @Override public Optional<IdentityStore.PendingRegistration> pendingByTokenHashForUpdate(byte[] hash) {
        return entityManager.createQuery("select p from PendingRegistrationEntity p where p.tokenHash=:hash",
                PendingRegistrationEntity.class).setParameter("hash", hash).setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream().findFirst().map(this::pending);
    }

    @Override public void updatePendingChallenge(UUID id, byte[] tokenHash, byte[] codeHash,
                                                   Instant expiresAt, Instant codeExpiresAt, Instant now) {
        PendingRegistrationEntity row = entityManager.find(PendingRegistrationEntity.class, id);
        row.tokenHash = tokenHash;
        row.codeHash = codeHash;
        row.expiresAt = expiresAt;
        row.codeExpiresAt = codeExpiresAt;
        row.codeFailedAttempts = 0;
        row.updatedAt = now;
    }

    @Override public void recordPendingCodeFailure(UUID id) {
        PendingRegistrationEntity row = entityManager.find(PendingRegistrationEntity.class, id);
        row.codeFailedAttempts++;
    }

    @Override public void deletePendingRegistration(UUID id) {
        entityManager.remove(entityManager.find(PendingRegistrationEntity.class, id));
    }

    @Override public Optional<Account> accountByEmailHash(byte[] hash) {
        return entityManager.createQuery("""
                select u from User u where u.emailLookupHash=:hash and u.deletedAt is null
                """, User.class).setParameter("hash", hash).getResultStream().findFirst().map(this::account);
    }

    @Override public Optional<Account> accountByEmailHashForUpdate(byte[] hash) {
        return entityManager.createQuery("""
                select u from User u where u.emailLookupHash=:hash and u.deletedAt is null
                """, User.class).setParameter("hash", hash).setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream().findFirst().map(this::account);
    }

    @Override public Optional<Account> accountById(UUID id) {
        User user = entityManager.find(User.class, id);
        return user == null || user.deletedAt != null ? Optional.empty() : Optional.of(account(user));
    }

    @Override public void setLoginFailure(UUID id, int failures, Instant locked, Instant now) {
        User user = entityManager.find(User.class, id);
        user.failedLoginCount = failures;
        user.lockedUntil = locked;
        user.updatedAt = now;
        user.rowVersion++;
    }

    @Override public void setLoginSuccess(UUID id, Instant now) {
        User user = entityManager.find(User.class, id);
        user.failedLoginCount = 0;
        user.lockedUntil = null;
        user.lastLoginAt = now;
        user.updatedAt = now;
        user.rowVersion++;
    }

    @Override public void setStatus(UUID id, String status, Instant now) {
        User user = entityManager.find(User.class, id);
        if (user == null) throw new IllegalStateException("Account missing");
        user.status = status;
        user.updatedAt = now;
        user.rowVersion++;
    }

    @Override public boolean cancelDeletion(UUID userId, Instant now) {
        int cancelled = entityManager.createNativeQuery("""
                UPDATE deletion_requests SET status='CANCELLED', cancelled_at=:now
                WHERE user_id=:user AND status='GRACE_PERIOD' AND scheduled_for>:now
                """).setParameter("user", userId).setParameter("now", now).executeUpdate();
        if (cancelled == 0) return false;
        setStatus(userId, "ACTIVE", now);
        audit(userId, "ACCOUNT_DELETION_CANCELLED", userId, now);
        return true;
    }

    @Override public void changePassword(UUID id, String hash, Instant now) {
        User user = entityManager.find(User.class, id);
        user.passwordHash = hash;
        user.updatedAt = now;
        user.rowVersion++;
    }

    @Override public void clearPassword(UUID id, Instant now) {
        User user = entityManager.find(User.class, id);
        if (user != null) {
            user.passwordHash = null;
            user.updatedAt = now;
            user.rowVersion++;
        }
    }

    @Override public void assignUserRole(UUID id, Instant now) {
        Role role = entityManager.createQuery("select r from Role r where r.code='USER'", Role.class)
                .getSingleResult();
        UserRole assignment = new UserRole();
        assignment.userId = id;
        assignment.roleId = role.id;
        assignment.assignedAt = now;
        entityManager.persist(assignment);
    }

    @Override public List<String> roles(UUID id) {
        return entityManager.createQuery("""
                select r.code from UserRole ur, Role r
                where ur.roleId=r.id and ur.userId=:userId
                  and (ur.expiresAt is null or ur.expiresAt>:now)
                """, String.class).setParameter("userId", id).setParameter("now", clock.instant()).getResultList();
    }

    @Override public List<String> permissions(UUID id) {
        return entityManager.createQuery("""
                select p.code from UserRole ur, RolePermission rp, Permission p
                where ur.roleId=rp.roleId and rp.permissionId=p.id and ur.userId=:userId
                  and (ur.expiresAt is null or ur.expiresAt>:now)
                """, String.class).setParameter("userId", id).setParameter("now", clock.instant()).getResultList();
    }

    @Override public void createSession(Session session) {
        AuthSession authSession = new AuthSession();
        authSession.id = session.id();
        authSession.userId = session.userId();
        authSession.tokenFamilyId = session.familyId();
        authSession.currentTokenHash = session.tokenHash();
        authSession.deviceName = session.deviceName();
        authSession.lastUsedAt = session.lastUsedAt();
        authSession.expiresAt = session.expiresAt();
        authSession.createdAt = session.createdAt();
        entityManager.persist(authSession);
    }

    @Override public Optional<Session> sessionForCurrentToken(byte[] hash) {
        return entityManager.createQuery("select s from AuthSession s where s.currentTokenHash=:hash", AuthSession.class)
                .setParameter("hash", hash).setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream().findFirst().map(this::session);
    }

    @Override public Optional<Session> sessionForUsedToken(byte[] hash) {
        return entityManager.createQuery("""
                select s from AuthRefreshHistory h, AuthSession s
                where h.sessionId=s.id and h.tokenHash=:hash
                """, AuthSession.class).setParameter("hash", hash)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE).getResultStream().findFirst().map(this::session);
    }

    @Override public Optional<Session> sessionById(UUID id) {
        return Optional.ofNullable(entityManager.find(AuthSession.class, id)).map(this::session);
    }

    @Override public List<Session> sessions(UUID userId) {
        return entityManager.createQuery("""
                select s from AuthSession s where s.userId=:userId
                  and s.revokedAt is null and s.expiresAt>:now order by s.createdAt desc
                """, AuthSession.class).setParameter("userId", userId).setParameter("now", clock.instant())
                .getResultStream().map(this::session).toList();
    }
    @Override public List<Session> allSessions(UUID userId) {
        return entityManager.createQuery("select s from AuthSession s where s.userId=:user order by s.createdAt desc",AuthSession.class)
                .setParameter("user",userId).getResultList().stream().map(this::session).toList();
    }

    @Override public void rotate(UUID sessionId, byte[] oldHash, byte[] newHash, Instant expiry, Instant now) {
        AuthRefreshHistory history = new AuthRefreshHistory();
        history.id = ids.next();
        history.tokenHash = oldHash;
        history.sessionId = sessionId;
        history.usedAt = now;
        entityManager.persist(history);
        AuthSession session = entityManager.find(AuthSession.class, sessionId);
        session.currentTokenHash = newHash;
        session.expiresAt = expiry;
        session.lastUsedAt = now;
    }

    @Override public void revokeFamily(UUID family, String reason, Instant now) {
        entityManager.createQuery("""
                update AuthSession s set s.revokedAt=:now, s.revokeReason=:reason
                where s.tokenFamilyId=:family and s.revokedAt is null
                """).setParameter("now", now).setParameter("reason", reason)
                .setParameter("family", family).executeUpdate();
        entityManager.clear();
    }

    @Override public void revokeSession(UUID userId, UUID sessionId, String reason, Instant now) {
        entityManager.createQuery("""
                update AuthSession s set s.revokedAt=:now, s.revokeReason=:reason
                where s.id=:sessionId and s.userId=:userId and s.revokedAt is null
                """).setParameter("now", now).setParameter("reason", reason)
                .setParameter("sessionId", sessionId).setParameter("userId", userId).executeUpdate();
        entityManager.clear();
    }

    @Override public void revokeOtherSessions(UUID userId, UUID except, Instant now) {
        entityManager.createQuery("""
                update AuthSession s set s.revokedAt=:now, s.revokeReason='USER_REVOKED'
                where s.userId=:userId and s.id<>:except and s.revokedAt is null
                """).setParameter("now", now).setParameter("userId", userId)
                .setParameter("except", except).executeUpdate();
        entityManager.clear();
    }

    @Override public void revokeAllSessions(UUID userId, String reason, Instant now) {
        entityManager.flush();
        entityManager.createQuery("""
                update AuthSession s set s.revokedAt=:now, s.revokeReason=:reason
                where s.userId=:userId and s.revokedAt is null
                """).setParameter("now", now).setParameter("reason", reason)
                .setParameter("userId", userId).executeUpdate();
        entityManager.clear();
    }

    @Override public void createActionToken(UUID id, UUID userId, byte[] hash, byte[] codeHash, String purpose,
                                             Instant expiresAt, Instant codeExpiresAt, Instant now) {
        AuthActionToken token = new AuthActionToken();
        token.id = id;
        token.userId = userId;
        token.tokenHash = hash;
        token.codeHash = codeHash;
        token.codeExpiresAt = codeExpiresAt;
        token.purpose = purpose;
        token.expiresAt = expiresAt;
        token.createdAt = now;
        entityManager.persist(token);
    }

    @Override
    public void revokeExistingActionTokens(UUID userId, String purpose, Instant now) {
        entityManager.createQuery("""
                update AuthActionToken t set t.consumedAt=:now
                where t.userId=:userId and t.purpose=:purpose and t.consumedAt is null
                """).setParameter("now", now).setParameter("userId", userId).setParameter("purpose", purpose)
                .executeUpdate();
    }

    @Override public Optional<UUID> consumeActionToken(byte[] hash, String purpose, Instant now) {
        return entityManager.createQuery("""
                select t from AuthActionToken t where t.tokenHash=:hash and t.purpose=:purpose
                """, AuthActionToken.class).setParameter("hash", hash).setParameter("purpose", purpose)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE).getResultStream().findFirst()
                .filter(t -> t.consumedAt == null && t.expiresAt.isAfter(now))
                .map(t -> { t.consumedAt = now; return t.userId; });
    }

    @Override
    public Optional<UUID> consumeActionCode(UUID userId, byte[] codeHash, String purpose, Instant now) {
        var token = entityManager.createQuery("""
                select t from AuthActionToken t
                where t.userId=:userId and t.purpose=:purpose and t.consumedAt is null
                  and t.codeExpiresAt > :now and t.codeFailedAttempts < 5
                order by t.createdAt desc
                """, AuthActionToken.class)
                .setParameter("userId", userId)
                .setParameter("purpose", purpose)
                .setParameter("now", now)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream()
                .findFirst()
                .orElse(null);

        if (token == null) {
            return Optional.empty();
        }

        if (token.codeHash == null || !java.security.MessageDigest.isEqual(token.codeHash, codeHash)) {
            token.codeFailedAttempts = token.codeFailedAttempts + 1;
            return Optional.empty();
        }

        token.consumedAt = now;
        return Optional.of(token.userId);
    }

    @Override
    public void recordActionCodeFailure(UUID userId, String purpose, Instant now) {
        var token = entityManager.createQuery("""
                select t from AuthActionToken t
                where t.userId=:userId and t.purpose=:purpose and t.consumedAt is null
                  and t.codeExpiresAt > :now and t.codeFailedAttempts < 5
                order by t.createdAt desc
                """, AuthActionToken.class)
                .setParameter("userId", userId)
                .setParameter("purpose", purpose)
                .setParameter("now", now)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream()
                .findFirst()
                .orElse(null);

        if (token != null) {
            token.codeFailedAttempts = token.codeFailedAttempts + 1;
        }
    }

    @Override
    public void setEmailVerified(UUID userId, Instant now) {
        entityManager.createQuery("""
                update User u set u.emailVerifiedAt=:now where u.id=:userId and u.emailVerifiedAt is null
                """).setParameter("now", now).setParameter("userId", userId).executeUpdate();
    }

    @Override public boolean actionTokenAlreadyConsumed(byte[] hash, String purpose) {
        return entityManager.createQuery("""
                select count(t) from AuthActionToken t where t.tokenHash=:hash
                  and t.purpose=:purpose and t.consumedAt is not null
                """, Long.class).setParameter("hash", hash).setParameter("purpose", purpose).getSingleResult() > 0;
    }

    @Override
    @Transactional
    public boolean recordRateLimit(byte[] subject, Instant now, int maximum, long windowSeconds) {
        Instant cutoff = now.minusSeconds(windowSeconds);
        entityManager.createNativeQuery("""
                INSERT INTO auth_rate_limits(subject_hash,attempts,window_started_at,blocked_until) VALUES (?1,1,?2,NULL)
                ON CONFLICT (subject_hash) DO UPDATE SET
                  attempts=CASE WHEN auth_rate_limits.window_started_at<?3 THEN 1 ELSE auth_rate_limits.attempts+1 END,
                  window_started_at=CASE WHEN auth_rate_limits.window_started_at<?3 THEN ?2 ELSE auth_rate_limits.window_started_at END
                """).setParameter(1, subject).setParameter(2, Timestamp.from(now))
                .setParameter(3, Timestamp.from(cutoff)).executeUpdate();
        Number attempts = (Number) entityManager.createNativeQuery(
                "SELECT attempts FROM auth_rate_limits WHERE subject_hash=?1")
                .setParameter(1, subject).getSingleResult();
        return attempts.intValue() <= maximum;
    }

    @Override
    public boolean isRateLimited(byte[] subject, Instant now, int maximum, long windowSeconds) {
        Instant cutoff = now.minusSeconds(windowSeconds);
        Number count = (Number) entityManager.createNativeQuery(
                "SELECT count(*) FROM auth_rate_limits WHERE subject_hash=?1 AND window_started_at>=?2 AND attempts>=?3")
                .setParameter(1, subject).setParameter(2, Timestamp.from(cutoff)).setParameter(3, maximum).getSingleResult();
        return count.intValue() > 0;
    }

    @Override
    @Transactional
    public void clearRateLimit(byte[] subject) {
        entityManager.createNativeQuery("DELETE FROM auth_rate_limits WHERE subject_hash=?1")
                .setParameter(1, subject).executeUpdate();
    }

    @Override
    public boolean sessionBelongsToUser(UUID sessionId, UUID userId) {
        Number count = (Number) entityManager.createNativeQuery(
                "SELECT count(*) FROM auth_sessions WHERE id=?1 AND user_id=?2 AND revoked_at IS NULL")
                .setParameter(1, sessionId).setParameter(2, userId).getSingleResult();
        return count.intValue() > 0;
    }

    @Override
    public boolean hasPassword(UUID userId) {
        User user = entityManager.find(User.class, userId);
        return user != null && user.passwordHash != null && !user.passwordHash.isBlank();
    }

    @Override
    public AccountPlan plan(UUID userId) {
        // Query, not find(): a User already in the persistence context may predate a plan change.
        List<Object[]> rows = entityManager.createQuery(
                        "select u.planTier, u.planExpiresAt from User u where u.id = :id", Object[].class)
                .setParameter("id", userId).getResultList();
        if (rows.isEmpty() || rows.getFirst()[0] == null) return AccountPlan.FREE_PLAN;
        return new AccountPlan((String) rows.getFirst()[0], (Instant) rows.getFirst()[1]);
    }

    @Override public void audit(UUID actor, String action, UUID target, Instant now) {
        AuditLog auditLog = new AuditLog();
        auditLog.id = ids.next();
        auditLog.actorUserId = actor;
        auditLog.actorType = "USER";
        auditLog.action = action;
        auditLog.targetType = "AUTH_SESSION";
        auditLog.targetId = target;
        auditLog.occurredAt = now;
        entityManager.persist(auditLog);
    }

    @Override @Transactional public void purgeExpired(Instant now) {
        entityManager.createQuery("delete from PendingRegistrationEntity p where p.expiresAt<:now")
                .setParameter("now", now).executeUpdate();
        entityManager.createQuery("delete from AuthActionToken t where t.expiresAt<:cutoff or t.consumedAt<:consumed")
                .setParameter("cutoff", now.minusSeconds(7 * 86400L))
                .setParameter("consumed", now.minusSeconds(86400)).executeUpdate();
        entityManager.createQuery("delete from AuthSession s where s.expiresAt<:cutoff")
                .setParameter("cutoff", now.minusSeconds(7 * 86400L)).executeUpdate();
        entityManager.createQuery("delete from AuthRateLimit r where r.windowStartedAt<:cutoff")
                .setParameter("cutoff", now.minusSeconds(86400)).executeUpdate();
    }

    private Account account(User user) {
        return new Account(user.id, user.emailLookupHash,
                new SensitiveDataCipher.Encrypted(user.encryptedEmail, user.emailIv,
                        user.emailWrappedKey, user.emailKeyVersion), user.passwordHash,
                user.status, user.failedLoginCount, user.lockedUntil, user.rowVersion, user.emailVerifiedAt);
    }

    private IdentityStore.PendingRegistration pending(PendingRegistrationEntity row) {
        return new IdentityStore.PendingRegistration(row.id, row.emailLookupHash,
                new SensitiveDataCipher.Encrypted(row.encryptedEmail, row.emailIv,
                        row.emailWrappedKey, row.emailKeyVersion), row.passwordHash,
                row.timezone, row.locale, row.termsVersion, row.privacyVersion,
                row.tokenHash, row.codeHash, row.expiresAt, row.codeExpiresAt, row.codeFailedAttempts);
    }

    private Session session(AuthSession authSession) {
        return new Session(authSession.id, authSession.userId, authSession.tokenFamilyId, authSession.currentTokenHash,
                authSession.expiresAt, authSession.revokedAt, authSession.createdAt, authSession.lastUsedAt, authSession.deviceName);
    }

    @Override
    public Optional<UUID> findUserIdByOAuth(String provider, String providerUserId) {
        return entityManager.createQuery(
                "select o.userId from UserOAuthIdentity o where o.provider = :provider and o.providerUserId = :puid",
                UUID.class)
                .setParameter("provider", provider)
                .setParameter("puid", providerUserId)
                .getResultStream()
                .findFirst();
    }

    @Override
    public void linkOAuthIdentity(UUID userId, String provider, String providerUserId, Instant now) {
        boolean exists = entityManager.createQuery(
                "select count(o) from UserOAuthIdentity o where o.provider = :provider and o.providerUserId = :puid",
                Long.class)
                .setParameter("provider", provider)
                .setParameter("puid", providerUserId)
                .getSingleResult() > 0;
        if (!exists) {
            UserOAuthIdentity identity = new UserOAuthIdentity();
            identity.id = ids.next();
            identity.userId = userId;
            identity.provider = provider;
            identity.providerUserId = providerUserId;
            identity.createdAt = now;
            identity.updatedAt = now;
            entityManager.persist(identity);
            entityManager.flush();
        }
    }

    @Override
    public void createOAuthAccount(Account account, String provider, String providerUserId, Instant now) {
        User user = new User();
        user.id = account.id();
        user.emailLookupHash = account.emailHash();
        user.encryptedEmail = account.email().ciphertext();
        user.emailIv = account.email().iv();
        user.emailWrappedKey = account.email().wrappedKey();
        user.emailKeyVersion = account.email().keyVersion();
        user.passwordHash = null;
        user.authProvider = provider;
        user.status = account.status();
        user.emailVerifiedAt = now;
        user.createdAt = now;
        user.updatedAt = now;
        entityManager.persist(user);

        UserOAuthIdentity identity = new UserOAuthIdentity();
        identity.id = ids.next();
        identity.userId = account.id();
        identity.provider = provider;
        identity.providerUserId = providerUserId;
        identity.createdAt = now;
        identity.updatedAt = now;
        entityManager.persist(identity);
        entityManager.flush();
    }

    @Override
    public void reclaimUnverifiedAccountForOAuth(UUID userId, String provider, Instant now) {
        User user = entityManager.find(User.class, userId);
        if (user != null) {
            user.authProvider = provider;
            user.passwordHash = null;
            user.emailVerifiedAt = now;
            user.updatedAt = now;
            entityManager.flush();
        }
    }
}