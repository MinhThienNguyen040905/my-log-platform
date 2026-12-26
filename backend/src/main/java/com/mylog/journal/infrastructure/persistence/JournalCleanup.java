package com.mylog.journal.infrastructure.persistence;

import com.mylog.journal.application.AssetDeletionQueue;
import com.mylog.journal.application.JournalStore;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

@Component
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
@ConditionalOnExpression("'${mylog.app-profile:all}' != 'api'")
class JournalCleanup {
    private final JournalStore store;
    private final AssetDeletionQueue files;
    private final Clock clock;

    JournalCleanup(JournalStore store, AssetDeletionQueue files, Clock clock) {
        this.store = store; this.files = files; this.clock = clock;
    }

    @Scheduled(cron = "0 35 3 * * *", zone = "UTC")
    @Transactional
    void purge() {
        Instant now = clock.instant(), cutoff = now.minus(Duration.ofDays(30));
        // Deleting an entry cascades to its image rows, so their files are queued first.
        files.addRemovedBefore(cutoff, now);
        store.purgeDeletedBefore(cutoff);
    }
}
