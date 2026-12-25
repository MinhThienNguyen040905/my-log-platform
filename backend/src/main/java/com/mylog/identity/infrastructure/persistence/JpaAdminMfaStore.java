package com.mylog.identity.infrastructure.persistence;

import com.mylog.identity.application.AdminMfaStore;
import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaAdminMfaStore implements AdminMfaStore {
    /** Matches no row: a token without a session has proved nothing. */
    private static final UUID NO_SESSION = new UUID(0, 0);
    private final EntityManager em;

    JpaAdminMfaStore(EntityManager em) { this.em = em; }

    @Override public Status status(UUID userId, UUID sessionId) {
        Tuple row = (Tuple) em.createNativeQuery("""
                SELECT EXISTS (SELECT 1 FROM admin_mfa WHERE user_id=?1 AND enabled_at IS NOT NULL) AS enabled,
                    (SELECT mfa_verified_at FROM auth_sessions WHERE id=?2 AND user_id=?1) AS verified_at
                """, Tuple.class).setParameter(1, userId).setParameter(2, sessionId == null ? NO_SESSION : sessionId).getSingleResult();
        return new Status(row.get("enabled", Boolean.class), row.get("verified_at", Instant.class));
    }

    @Override public Factor lock(UUID userId) {
        em.createNativeQuery("INSERT INTO admin_mfa (user_id) VALUES (?1) ON CONFLICT DO NOTHING")
                .setParameter(1, userId).executeUpdate();
        Tuple row = (Tuple) em.createNativeQuery("""
                SELECT secret_ciphertext, secret_iv, secret_wrapped_key, secret_key_version, last_used_step,
                    pending_ciphertext, pending_iv, pending_wrapped_key, pending_key_version, pending_expires_at
                FROM admin_mfa WHERE user_id=?1 FOR UPDATE
                """, Tuple.class).setParameter(1, userId).getSingleResult();
        Long lastUsed = row.get("last_used_step", Long.class);
        return new Factor(encrypted(row, "secret"), lastUsed == null ? 0 : lastUsed,
                encrypted(row, "pending"), row.get("pending_expires_at", Instant.class));
    }

    @Override public void savePending(UUID userId, Encrypted secret, Instant expiresAt) {
        em.createNativeQuery("""
                UPDATE admin_mfa SET pending_ciphertext=?2, pending_iv=?3, pending_wrapped_key=?4, pending_key_version=?5,
                    pending_expires_at=?6 WHERE user_id=?1
                """).setParameter(1, userId).setParameter(2, secret.ciphertext()).setParameter(3, secret.iv())
                .setParameter(4, secret.wrappedKey()).setParameter(5, secret.keyVersion())
                .setParameter(6, Timestamp.from(expiresAt)).executeUpdate();
    }

    @Override public void activatePending(UUID userId, long usedStep, Instant now) {
        em.createNativeQuery("""
                UPDATE admin_mfa SET secret_ciphertext=pending_ciphertext, secret_iv=pending_iv,
                    secret_wrapped_key=pending_wrapped_key, secret_key_version=pending_key_version,
                    enabled_at=?2, last_used_step=?3, pending_ciphertext=NULL, pending_iv=NULL, pending_wrapped_key=NULL,
                    pending_key_version=NULL, pending_expires_at=NULL WHERE user_id=?1
                """).setParameter(1, userId).setParameter(2, Timestamp.from(now)).setParameter(3, usedStep).executeUpdate();
        em.createNativeQuery("UPDATE auth_sessions SET mfa_verified_at=NULL WHERE user_id=?1 AND mfa_verified_at IS NOT NULL")
                .setParameter(1, userId).executeUpdate();
    }

    @Override public void useStep(UUID userId, long step) {
        em.createNativeQuery("UPDATE admin_mfa SET last_used_step=?2 WHERE user_id=?1")
                .setParameter(1, userId).setParameter(2, step).executeUpdate();
    }

    @Override public void replaceRecoveryCodes(UUID userId, List<byte[]> hashes) {
        em.createNativeQuery("DELETE FROM admin_mfa_recovery_codes WHERE user_id=?1").setParameter(1, userId).executeUpdate();
        for (byte[] hash : hashes)
            em.createNativeQuery("INSERT INTO admin_mfa_recovery_codes (user_id, code_hash) VALUES (?1, ?2)")
                    .setParameter(1, userId).setParameter(2, hash).executeUpdate();
    }

    @Override public boolean useRecoveryCode(UUID userId, byte[] hash, Instant now) {
        return em.createNativeQuery("""
                UPDATE admin_mfa_recovery_codes SET used_at=?3 WHERE user_id=?1 AND code_hash=?2 AND used_at IS NULL
                """).setParameter(1, userId).setParameter(2, hash).setParameter(3, Timestamp.from(now)).executeUpdate() == 1;
    }

    @Override public int unusedRecoveryCodes(UUID userId) {
        return ((Number) em.createNativeQuery("SELECT count(*) FROM admin_mfa_recovery_codes WHERE user_id=?1 AND used_at IS NULL")
                .setParameter(1, userId).getSingleResult()).intValue();
    }

    @Override public void verifySession(UUID userId, UUID sessionId, Instant now) {
        em.createNativeQuery("UPDATE auth_sessions SET mfa_verified_at=?3 WHERE id=?1 AND user_id=?2")
                .setParameter(1, sessionId).setParameter(2, userId).setParameter(3, Timestamp.from(now)).executeUpdate();
    }

    private static Encrypted encrypted(Tuple row, String prefix) {
        byte[] ciphertext = row.get(prefix + "_ciphertext", byte[].class);
        return ciphertext == null ? null : new Encrypted(ciphertext, row.get(prefix + "_iv", byte[].class),
                row.get(prefix + "_wrapped_key", byte[].class), row.get(prefix + "_key_version", String.class));
    }
}
