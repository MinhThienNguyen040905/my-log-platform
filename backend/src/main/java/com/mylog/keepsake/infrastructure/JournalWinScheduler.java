package com.mylog.keepsake.infrastructure;

import com.mylog.keepsake.application.JournalWinService;
import com.mylog.keepsake.application.JournalWinService.Outcome;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Reads entries only when a reader is configured; the clean-up always runs. Never on API-only nodes. */
@Component
@ConditionalOnExpression("'${mylog.app-profile:all}' != 'api' and '${mylog.identity.enabled:false}' == 'true'")
class JournalWinScheduler {
    private static final int ENTRIES_PER_POLL = 5;
    private final JournalWinService wins;

    JournalWinScheduler(JournalWinService wins) { this.wins = wins; }

    @Scheduled(initialDelayString = "${mylog.small-wins.poll-delay-ms:30000}", fixedDelayString = "${mylog.small-wins.poll-delay-ms:30000}")
    void read() {
        for (int i = 0; i < ENTRIES_PER_POLL; i++) {
            Outcome outcome = wins.readNext();
            if (outcome == Outcome.IDLE || outcome == Outcome.FAILED) return;
        }
    }

    @Scheduled(initialDelayString = "${mylog.small-wins.purge-delay-ms:600000}", fixedDelayString = "${mylog.small-wins.purge-delay-ms:600000}")
    void purge() { wins.purge(); }
}
