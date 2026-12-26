package com.mylog.user.application;

import com.mylog.identity.application.AccountDeletionMailEvent;
import com.mylog.identity.application.IdentityService;
import com.mylog.journal.application.AssetDeletionQueue;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.user.application.query.DeletionView;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/**
 * Account deletion (UC-23): a request closes the account at once and is carried out seven days later, unless the owner
 * signs in again before that ({@code IdentityStore.cancelDeletion}).
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AccountDeletionService {
    private static final Logger log = LoggerFactory.getLogger(AccountDeletionService.class);
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("HH:mm 'ngày' dd/MM/yyyy");
    private static final int STUCK_ATTEMPTS = 10;
    private final DeletionStore store;
    private final AccountPurge purge;
    private final AssetDeletionQueue files;
    private final ProfileAvatarCleanup avatars;
    private final IdentityService identity;
    private final UserProfileUseCase profiles;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;
    private final Clock clock;
    private final TransactionTemplate transactions;
    private final ApplicationEventPublisher events;
    private final boolean enabled;
    @Value("${mylog.app-profile:all}") private String appProfile;

    public AccountDeletionService(DeletionStore store, AccountPurge purge, AssetDeletionQueue files,
            ProfileAvatarCleanup avatars, IdentityService identity, UserProfileUseCase profiles, SensitiveDataCipher cipher,
            IdGenerator ids, Clock clock, TransactionTemplate transactions, ApplicationEventPublisher events,
            @Value("${mylog.deletion.enabled:true}") boolean enabled) {
        this.store = store; this.purge = purge; this.files = files; this.avatars = avatars; this.identity = identity;
        this.profiles = profiles; this.cipher = cipher; this.ids = ids; this.clock = clock;
        this.transactions = transactions; this.events = events; this.enabled = enabled;
    }

    public boolean enabled() { return enabled; }

    public DeletionView request(UUID userId, UUID sessionId, String password) {
        if (!enabled) throw new ResourceNotFoundException("Chức năng xóa tài khoản đang tắt.");
        identity.confirmIdentity(userId, sessionId, password, "account-deletion");
        Instant now = clock.instant();
        try {
            return transactions.execute(status -> {
                if (store.isLastActiveAdmin(userId, now)) throw new ConflictException("LAST_ADMIN");
                DeletionView view = store.create(ids.next(), userId, cipher.lookupHash("deleted-user:" + userId),
                        now, now.plus(7, ChronoUnit.DAYS));
                String zone = profiles.get(userId).timezone();
                events.publishEvent(new AccountDeletionMailEvent(identity.exportEmail(userId),
                        WHEN.format(view.scheduledFor().atZone(ZoneId.of(zone))) + " (múi giờ " + zone + ")"));
                identity.beginDeletion(userId);
                return view;
            });
        } catch (DataIntegrityViolationException e) { throw new ConflictException("Deletion already requested."); }
    }

    @Scheduled(fixedDelayString = "${mylog.deletion.poll-delay-ms:5000}")
    public void poll() {
        if (!enabled || "api".equals(appProfile)) return;
        transactions.executeWithoutResult(s -> store.purgeAudit(clock.instant().minus(365, ChronoUnit.DAYS)));
        DeletionStore.Work work = transactions.execute(s -> store.claim(clock.instant()).orElse(null));
        if (work == null) return;
        try {
            avatars.deleteAll(work.userId());
            String email = emailOf(work.userId());
            transactions.executeWithoutResult(s -> {
                files.addAllOf(work.userId(), clock.instant());
                purge.purge(work.userId());
                store.complete(work.id(), clock.instant());
                if (email != null) events.publishEvent(new AccountDeletionMailEvent(email, null));
            });
        } catch (Exception e) {
            log.warn("Account deletion {} failed at attempt {}: {}", work.id(), work.attempt(), e.getClass().getSimpleName());
            transactions.executeWithoutResult(s -> store.fail(work.id(),
                    work.attempt() >= STUCK_ATTEMPTS ? "DELETION_STUCK" : "CLEANUP_RETRY",
                    clock.instant().plusSeconds(Math.min(86400, 60L << Math.min(work.attempt(), 11)))));
        }
    }

    /** Read before the account is gone. An address that cannot be read costs the last email, not the deletion. */
    private String emailOf(UUID userId) {
        try { return identity.exportEmail(userId); }
        catch (RuntimeException e) {
            log.warn("No completion email for an account deletion: {}", e.getClass().getSimpleName());
            return null;
        }
    }
}
