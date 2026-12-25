package com.mylog.keepsake.application;

import com.mylog.analysis.application.SmallWinReadingService;
import com.mylog.journal.application.JournalAnalysisAccess;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * Shows small progress found in the journal (UC-19, stage 2): at most one sentence per entry, word for word, for
 * users who agreed to it. Not transactional as a whole: the provider is called between two short transactions.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class JournalWinService {
    public static final String CONSENT = "SMALL_WINS";
    static final int WINDOW_DAYS = 30;
    static final int MAX_ATTEMPTS = 5;
    private static final Duration LEASE = Duration.ofMinutes(5);
    private static final Duration FIRST_RETRY = Duration.ofMinutes(10);

    /** IDLE: nothing to read. FAILED: the provider did not answer, so stop for now. */
    public enum Outcome { IDLE, READ, SKIPPED, FAILED }

    private final JournalWinStore store;
    private final WinStore wins;
    private final SmallWinReadingService reader;
    private final JournalAnalysisAccess journal;
    private final UserProfileUseCase users;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;
    private final TransactionTemplate tx;
    private final Clock clock;

    public JournalWinService(JournalWinStore store, WinStore wins, SmallWinReadingService reader, JournalAnalysisAccess journal,
                             UserProfileUseCase users, SensitiveDataCipher cipher, IdGenerator ids, TransactionTemplate tx,
                             Clock clock) {
        this.store = store;
        this.wins = wins;
        this.reader = reader;
        this.journal = journal;
        this.users = users;
        this.cipher = cipher;
        this.ids = ids;
        this.tx = tx;
        this.clock = clock;
    }

    public boolean available() { return reader.available(); }

    public Outcome readNext() {
        if (!available()) return Outcome.IDLE;
        Instant now = clock.instant();
        LocalDate from = LocalDate.ofInstant(now, ZoneOffset.UTC).minusDays(WINDOW_DAYS);
        var claim = tx.execute(s -> store.claim(from, MAX_ATTEMPTS, now, now.plus(LEASE))).orElse(null);
        if (claim == null) return Outcome.IDLE;
        var input = tx.execute(s -> allowedInput(claim));
        if (input == null) return Outcome.SKIPPED;
        var reading = reader.read(claim.userId(), input.title(), input.plainText());
        if (!reading.succeeded()) {
            Duration wait = FIRST_RETRY.multipliedBy(1L << (claim.attempt() - 1));
            tx.executeWithoutResult(s -> store.retryAt(claim, clock.instant().plus(wait)));
            return Outcome.FAILED;
        }
        return tx.execute(s -> save(claim, reading.sentence()));
    }

    public int purge() { return tx.execute(s -> store.purge()); }

    private Outcome save(JournalWinStore.Claim claim, String sentence) {
        // Consent, screening or the text may have changed while the provider was answering.
        if (!store.lock(claim) || allowedInput(claim) == null) return Outcome.SKIPPED;
        Instant now = clock.instant();
        WinStore.Win win = null;
        if (sentence != null && wins.count(claim.userId()) < SmallWinService.MAX_WINS) {
            UUID id = ids.next();
            win = new WinStore.Win(id, claim.userId(), cipher.encrypt(SmallWinService.TEXT, claim.userId(), id, sentence),
                    claim.day(), claim.entryId(), now, now, 0, claim.contentVersion());
        }
        store.finish(claim, win, now);
        return Outcome.READ;
    }

    private JournalAnalysisAccess.Input allowedInput(JournalWinStore.Claim claim) {
        if (!users.isConsentGranted(claim.userId(), "AI_PROCESSING") || !users.isConsentGranted(claim.userId(), CONSENT)) return null;
        return journal.loadForPatterns(claim.userId(), claim.entryId(), claim.contentVersion());
    }
}
