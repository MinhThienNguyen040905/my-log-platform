package com.mylog.user.application;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/** Bounded keyset scans, safe to restart or run on several workers: profile CAS arbitrates. */
@Component
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class ProfileAvatarMigrationWorker {
    private final UserStore users;
    private final UserProfileService profiles;
    private final TransactionTemplate transactions;
    private final Clock clock;
    private UUID cursor;
    private Instant nextScan=Instant.MIN;
    @Value("${mylog.app-profile:all}") private String appProfile;
    @Value("${mylog.cloudinary.enabled:false}") private boolean enabled;
    public ProfileAvatarMigrationWorker(UserStore users, UserProfileService profiles,
                                       TransactionTemplate transactions, Clock clock) {
        this.users=users; this.profiles=profiles; this.transactions=transactions; this.clock=clock;
    }
    @Scheduled(fixedDelayString = "${mylog.profile-avatar.migration-delay-ms:15000}")
    public void poll() {
        if (!enabled || "api".equals(appProfile) || clock.instant().isBefore(nextScan)) return;
        var page=transactions.execute(s -> users.listUserIds(cursor,20));
        for (UUID userId : page) {
            try { profiles.migrateLegacyAvatar(userId); }
            catch (RuntimeException deferred) { /* Retry on next scan; never overwrite concurrent edits. */ }
            cursor=userId;
        }
        if (page.size()<20) { cursor=null; nextScan=clock.instant().plusSeconds(3600); }
    }
}
