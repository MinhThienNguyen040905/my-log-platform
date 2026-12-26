package com.mylog.journal.application;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;

/** Deletes queued image files. A failing storage only delays a file; it is retried until storage confirms. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
@ConditionalOnExpression("'${mylog.app-profile:all}' != 'api'")
public class AssetDeletionWorker {
    private final AssetDeletionQueue queue;
    private final JournalAssetStorage storage;
    private final TransactionTemplate transactions;
    private final Clock clock;
    private final int batchSize;

    public AssetDeletionWorker(AssetDeletionQueue queue, JournalAssetStorage storage, TransactionTemplate transactions,
                               Clock clock, @Value("${mylog.assets.deletion-batch-size:20}") int batchSize) {
        this.queue = queue; this.storage = storage; this.transactions = transactions; this.clock = clock;
        this.batchSize = batchSize;
    }

    @Scheduled(fixedDelayString = "${mylog.assets.deletion-delay-ms:15000}")
    public void poll() {
        for (int i = 0; i < batchSize; i++) {
            var work = transactions.execute(status -> queue.claim(clock.instant()).orElse(null));
            if (work == null) return;
            try {
                storage.delete(work.publicId(), work.assetType(), work.deliveryType());
            } catch (RuntimeException e) {
                long delay = Math.min(86400, 60L << Math.min(work.attempt() - 1, 11));
                transactions.executeWithoutResult(status -> queue.retry(work, clock.instant().plusSeconds(delay)));
                continue;
            }
            transactions.executeWithoutResult(status -> queue.done(work));
        }
    }
}
