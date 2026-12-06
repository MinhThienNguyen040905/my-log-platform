package com.mylog.user.application;

import com.mylog.platform.web.DependencyUnavailableException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.Clock;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class ProfileAvatarCleanup {
    private final ProfileAvatarAssetStore assets;
    private final ProfileAvatarStorage storage;
    private final TransactionTemplate transactions;
    private final Clock clock;
    @Value("${mylog.app-profile:all}") private String appProfile;
    @Value("${mylog.cloudinary.enabled:false}") private boolean enabled;
    public ProfileAvatarCleanup(ProfileAvatarAssetStore assets, ProfileAvatarStorage storage,
                                TransactionTemplate transactions, Clock clock) {
        this.assets=assets; this.storage=storage; this.transactions=transactions; this.clock=clock;
    }
    @Scheduled(fixedDelayString = "${mylog.profile-avatar.cleanup-delay-ms:15000}")
    public void poll() {
        if (!enabled || "api".equals(appProfile)) return;
        for (int i=0; i<10; i++) {
            var work = transactions.execute(s -> assets.claim(clock.instant()).orElse(null));
            if (work==null) return;
            try {
                storage.delete(work.publicId());
                transactions.executeWithoutResult(s -> assets.complete(work.id(), work.attempts()));
            } catch (RuntimeException failure) {
                transactions.executeWithoutResult(s -> assets.retry(work.id(), work.attempts(), clock.instant()
                        .plusSeconds(Math.min(86400, 60L << Math.min(work.attempts(),10)))));
            }
        }
    }
    /** Account deletion must finish provider deletion before purging owner/profile rows. */
    public void deleteAll(UUID userId) {
        var owned = transactions.execute(s -> assets.listOwned(userId));
        for (var asset : owned) {
            if ("UPLOADING".equals(asset.state()) && asset.availableAt().isAfter(clock.instant()))
                throw new DependencyUnavailableException();
            if ("DELETE_PENDING".equals(asset.state()) && asset.availableAt().isAfter(clock.instant()))
                throw new DependencyUnavailableException();
            storage.delete(asset.publicId());
            transactions.executeWithoutResult(s -> assets.removeOwned(userId,asset.id()));
        }
    }
}
