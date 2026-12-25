package com.mylog.user.application;

import com.mylog.identity.application.IdentityService;
import com.mylog.journal.application.JournalAssetService;
import com.mylog.journal.application.JournalAssetService.StoredFile;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * "Start a new journey": permanently deletes the user's journal, check-ins, analyses, insights, reports,
 * self-care data, letters, exports, feedback and safety events, keeping the account. Accounts with a password confirm
 * it (rate limited); passwordless (Google) accounts must have signed in within the last 10 minutes.
 * Stored image files are removed after the database commit.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class DataResetService {
    private final IdentityService identity;
    private final AccountDataReset reset;
    private final JournalAssetService assets;
    private final TransactionTemplate transactions;
    private final Clock clock;

    public DataResetService(IdentityService identity, AccountDataReset reset, JournalAssetService assets,
                            TransactionTemplate transactions, Clock clock) {
        this.identity = identity; this.reset = reset; this.assets = assets; this.transactions = transactions; this.clock = clock;
    }

    public void reset(UUID userId, UUID sessionId, String password) {
        identity.confirmIdentity(userId, sessionId, password, "data-reset");
        List<StoredFile> files = transactions.execute(status -> {
            reset.lock(userId);
            List<StoredFile> stored = assets.storedFiles(userId);
            reset.reset(userId, clock.instant());
            return stored;
        });
        assets.deleteStoredFiles(Objects.requireNonNullElse(files, List.of()));
    }
}
