package com.mylog.identity.application;

import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.RateLimitExceededException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Second factor for administrators (spec 14-admin UC-32). A session has no admin permission until it proved the
 * factor within {@link #VERIFIED_FOR}; {@code IdentityAuthenticationConverter} asks {@link #locked} on every request.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminMfaService {
    public enum State { NOT_APPLICABLE, SETUP_REQUIRED, CODE_REQUIRED, VERIFIED }
    public record Access(State state, Instant verifiedUntil) {}
    public record Setup(String secret, String otpauthUri) {}
    public record Verification(Instant verifiedUntil, int recoveryCodesLeft) {}

    static final Duration VERIFIED_FOR = Duration.ofHours(12);
    private static final Duration PENDING_FOR = Duration.ofMinutes(10);
    private static final int MAX_FAILURES = 5;
    private static final long FAILURE_WINDOW_SECONDS = 900;
    private static final int RECOVERY_CODES = 10;
    /** No letters or digits that look alike. */
    private static final String RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
    private static final String SECRET = "admin_mfa.secret";

    private final AdminMfaStore store;
    private final IdentityStore accounts;
    private final IdentityService identity;
    private final SensitiveDataCipher cipher;
    private final SecureRandom random;
    private final ApplicationEventPublisher events;
    private final Clock clock;
    private final boolean required;

    AdminMfaService(AdminMfaStore store, IdentityStore accounts, IdentityService identity, SensitiveDataCipher cipher,
                    SecureRandom random, ApplicationEventPublisher events, Clock clock, Environment environment,
                    @Value("${mylog.identity.admin-mfa.required:false}") boolean required) {
        if (!required && !environment.acceptsProfiles(Profiles.of("(local | test) & !staging & !prod")))
            throw new IllegalStateException("MYLOG_ADMIN_MFA_REQUIRED can be false only with the local or test profile");
        this.store = store; this.accounts = accounts; this.identity = identity; this.cipher = cipher;
        this.random = random; this.events = events; this.clock = clock; this.required = required;
    }

    @Transactional(readOnly = true)
    public Access access(UUID userId, UUID sessionId) {
        if (!required || !isAdmin(userId)) return new Access(State.NOT_APPLICABLE, null);
        var status = store.status(userId, sessionId);
        if (!status.enabled()) return new Access(State.SETUP_REQUIRED, null);
        return inForce(status) ? new Access(State.VERIFIED, status.verifiedAt().plus(VERIFIED_FOR))
                : new Access(State.CODE_REQUIRED, null);
    }

    /** True when this session must not use the permissions its account holds. */
    @Transactional(readOnly = true)
    public boolean locked(UUID userId, UUID sessionId) {
        State state = access(userId, sessionId).state();
        return state == State.SETUP_REQUIRED || state == State.CODE_REQUIRED;
    }

    /** Starts the first setup after confirming who asks, or a change of phone with a code from the current one. */
    @Transactional(noRollbackFor = AdminMfaCodeException.class)
    public Setup setup(UUID userId, UUID sessionId, String password, String code) {
        requireAdmin(userId, sessionId);
        var factor = store.lock(userId);
        if (factor.enabled()) {
            requireVerified(userId, sessionId);
            useCode(userId, sessionId, factor, code);
        } else {
            identity.confirmIdentity(userId, sessionId, password, "admin-mfa");
        }
        byte[] bytes = new byte[Totp.SECRET_BYTES];
        random.nextBytes(bytes);
        String secret = Totp.base32(bytes);
        store.savePending(userId, cipher.encrypt(SECRET, userId, userId, secret), clock.instant().plus(PENDING_FOR));
        return new Setup(secret, "otpauth://totp/MyLog:admin?secret=" + secret + "&issuer=MyLog&algorithm=SHA1&digits=6&period=30");
    }

    /** The first code of the new secret puts it in force and opens this session. Returns the recovery codes. */
    @Transactional(noRollbackFor = AdminMfaCodeException.class)
    public List<String> confirmSetup(UUID userId, UUID sessionId, String code) {
        requireAdmin(userId, sessionId);
        var factor = store.lock(userId);
        Instant now = clock.instant();
        if (factor.pending() == null || !factor.pendingExpiresAt().isAfter(now))
            throw new ConflictException("Mã QR đã hết hạn. Hãy tạo lại mã mới.");
        long step = matchCode(userId, sessionId, factor.pending(), code, 0);
        store.activatePending(userId, step, now);
        List<String> codes = newRecoveryCodes(userId);
        store.verifySession(userId, sessionId, now);
        accounts.audit(userId, factor.enabled() ? "ADMIN_MFA_RESET" : "ADMIN_MFA_ENABLED", sessionId, now);
        tellOwner(userId, factor.enabled() ? AdminMfaChangedEvent.Change.RESET : AdminMfaChangedEvent.Change.ENABLED, now);
        return codes;
    }

    /** Opens this session with a code from the app or, when {@code code} is null, with a recovery code. */
    @Transactional(noRollbackFor = AdminMfaCodeException.class)
    public Verification verify(UUID userId, UUID sessionId, String code, String recoveryCode) {
        requireAdmin(userId, sessionId);
        var factor = lockEnabled(userId);
        Instant now = clock.instant();
        if (code != null) {
            useCode(userId, sessionId, factor, code);
        } else {
            requireAttempt(userId, now);
            if (!store.useRecoveryCode(userId, recoveryHash(userId, recoveryCode), now)) throw failure(userId, sessionId, now);
            accounts.clearRateLimit(attempts(userId));
            accounts.audit(userId, "ADMIN_MFA_RECOVERY_USED", sessionId, now);
            tellOwner(userId, AdminMfaChangedEvent.Change.RECOVERY_USED, now);
        }
        store.verifySession(userId, sessionId, now);
        accounts.audit(userId, "ADMIN_MFA_VERIFIED", sessionId, now);
        return new Verification(now.plus(VERIFIED_FOR), store.unusedRecoveryCodes(userId));
    }

    @Transactional(noRollbackFor = AdminMfaCodeException.class)
    public List<String> regenerateRecoveryCodes(UUID userId, UUID sessionId, String code) {
        requireAdmin(userId, sessionId);
        var factor = lockEnabled(userId);
        requireVerified(userId, sessionId);
        useCode(userId, sessionId, factor, code);
        accounts.audit(userId, "ADMIN_MFA_RECOVERY_REGENERATED", sessionId, clock.instant());
        return newRecoveryCodes(userId);
    }

    private boolean isAdmin(UUID userId) { return !accounts.permissions(userId).isEmpty(); }

    /** By the stored role: while the session is locked its token carries no permission to check. */
    private void requireAdmin(UUID userId, UUID sessionId) {
        if (sessionId == null || !isAdmin(userId)) throw new AccessDeniedException("Not an administrator");
    }

    private void requireVerified(UUID userId, UUID sessionId) {
        if (!inForce(store.status(userId, sessionId))) throw new AccessDeniedException("Session has not proved the second factor");
    }

    private boolean inForce(AdminMfaStore.Status status) {
        return status.enabled() && status.verifiedAt() != null && status.verifiedAt().plus(VERIFIED_FOR).isAfter(clock.instant());
    }

    private AdminMfaStore.Factor lockEnabled(UUID userId) {
        var factor = store.lock(userId);
        if (!factor.enabled()) throw new ConflictException("Chưa thiết lập xác minh hai lớp.");
        return factor;
    }

    private void useCode(UUID userId, UUID sessionId, AdminMfaStore.Factor factor, String code) {
        store.useStep(userId, matchCode(userId, sessionId, factor.secret(), code, factor.lastUsedStep()));
    }

    /** Runs under the row lock, so parallel guesses are counted one by one. */
    private long matchCode(UUID userId, UUID sessionId, SensitiveDataCipher.Encrypted secret, String code, long lastUsed) {
        Instant now = clock.instant();
        requireAttempt(userId, now);
        var step = code == null ? java.util.OptionalLong.empty()
                : Totp.match(Totp.fromBase32(cipher.decrypt(SECRET, userId, userId, secret)), code, now, lastUsed);
        if (step.isEmpty()) throw failure(userId, sessionId, now);
        accounts.clearRateLimit(attempts(userId));
        return step.getAsLong();
    }

    private byte[] attempts(UUID userId) { return cipher.lookupHash("admin-mfa-attempt:" + userId); }

    private void requireAttempt(UUID userId, Instant now) {
        if (accounts.isRateLimited(attempts(userId), now, MAX_FAILURES, FAILURE_WINDOW_SECONDS)) throw new RateLimitExceededException();
    }

    private AdminMfaCodeException failure(UUID userId, UUID sessionId, Instant now) {
        accounts.recordRateLimit(attempts(userId), now, MAX_FAILURES, FAILURE_WINDOW_SECONDS);
        if (accounts.isRateLimited(attempts(userId), now, MAX_FAILURES, FAILURE_WINDOW_SECONDS))
            accounts.audit(userId, "ADMIN_MFA_LOCKED", sessionId, now);
        return new AdminMfaCodeException();
    }

    private List<String> newRecoveryCodes(UUID userId) {
        List<String> codes = Stream.generate(this::recoveryCode).distinct().limit(RECOVERY_CODES).toList();
        store.replaceRecoveryCodes(userId, codes.stream().map(code -> recoveryHash(userId, code)).toList());
        return codes;
    }

    private String recoveryCode() {
        var code = new StringBuilder();
        for (int i = 0; i < 10; i++) {
            if (i == 5) code.append('-');
            code.append(RECOVERY_ALPHABET.charAt(random.nextInt(RECOVERY_ALPHABET.length())));
        }
        return code.toString();
    }

    private byte[] recoveryHash(UUID userId, String code) {
        return cipher.tokenHash("ADMIN_MFA_RECOVERY:" + userId + ":" + code.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", ""));
    }

    private void tellOwner(UUID userId, AdminMfaChangedEvent.Change change, Instant now) {
        events.publishEvent(new AdminMfaChangedEvent(userId, identity.exportEmail(userId), change, now));
    }
}
