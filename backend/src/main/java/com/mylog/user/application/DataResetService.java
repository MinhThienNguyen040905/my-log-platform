package com.mylog.user.application;

import com.mylog.identity.application.IdentityService;
import com.mylog.journal.application.AssetDeletionQueue;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.util.UUID;

/**
 * "Start a new journey": permanently deletes the user's journal, check-ins, analyses, insights, reports,
 * self-care data, letters, exports, feedback and safety events, keeping the account. Accounts with a password confirm
 * it (rate limited); passwordless (Google) accounts must have signed in within the last 10 minutes.
 * Stored image files are queued in the same transaction and removed by a worker.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class DataResetService {
    private final IdentityService identity;
    private final AccountDataReset reset;
    private final AssetDeletionQueue files;
    private final TransactionTemplate transactions;
    private final Clock clock;

    public DataResetService(IdentityService identity, AccountDataReset reset, AssetDeletionQueue files,
                            TransactionTemplate transactions, Clock clock) {
        this.identity = identity; this.reset = reset; this.files = files; this.transactions = transactions; this.clock = clock;
    }

    public void reset(UUID userId, UUID sessionId, String password) {
        identity.confirmIdentity(userId, sessionId, password, "data-reset");
        transactions.executeWithoutResult(status -> {
            reset.lock(userId);
            files.addAllOf(userId, clock.instant());
            reset.reset(userId, clock.instant());
        });
    }
}
