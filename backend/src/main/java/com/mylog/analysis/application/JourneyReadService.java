package com.mylog.analysis.application;

import com.mylog.journal.application.JournalAnalysisAccess;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * B1 of the reflection journey (spec/15 §3, §7.1): reads the user's last-30-day entries once per entry version
 * with the unified reader, one provider call per entry. Consent is checked before every call: AI_PROCESSING and
 * THINKING_PATTERNS are required; topics are kept only at journey scope (document version jr-v1), otherwise
 * only thinking-pattern signals are stored and the entry is read again for topics if journey consent comes later.
 * Only entries screened for ordinary processing (risk NORMAL/LOW) are read. Deliberately not transactional:
 * the reader may call a provider.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class JourneyReadService {
    /** Extractions written by the unified reader; thinking-pattern codes stay tp-v1. */
    public static final String TAXONOMY_VERSION = ThinkingPatternTaxonomy.VERSION + ".jr1";
    public static final int WINDOW_DAYS = 30;

    /**
     * {@code status}: OK, CONSENT_REQUIRED, READER_UNAVAILABLE or READER_FAILED. More means pending work.
     * Counts only, never text.
     */
    public record Summary(String status, int read, int signals, int topics, int skipped, int failed, boolean more) {
        static Summary of(String status) { return new Summary(status, 0, 0, 0, 0, 0, false); }
    }

    private final ObjectProvider<PatternExtractor> reader;
    private final PatternSignalStore store;
    private final JournalAnalysisAccess journal;
    private final UserProfileUseCase users;
    private final Clock clock;

    public JourneyReadService(ObjectProvider<PatternExtractor> reader, PatternSignalStore store,
                              JournalAnalysisAccess journal, UserProfileUseCase users, Clock clock) {
        this.reader = reader; this.store = store; this.journal = journal; this.users = users; this.clock = clock;
    }

    /** Reads at most {@code maxEntries} pending entries dated within 30 days up to {@code today} (user's date). */
    public Summary readRecent(UUID userId, LocalDate today, int maxEntries) {
        PatternExtractor extractor = reader.getIfAvailable();
        if (extractor == null) return Summary.of("READER_UNAVAILABLE");
        JourneyConsent.Scope scope = scope(userId);
        if (scope == JourneyConsent.Scope.NONE) return Summary.of("CONSENT_REQUIRED");

        LocalDate from = today.minusDays(WINDOW_DAYS - 1L);
        store.purgeStale(userId);
        List<PatternSignalStore.Candidate> pending = store.pendingForReading(userId, from, today, TAXONOMY_VERSION,
                scope == JourneyConsent.Scope.JOURNEY, maxEntries + 1);
        int read = 0, signals = 0, topics = 0, skipped = 0, failed = 0;
        for (var candidate : pending.subList(0, Math.min(pending.size(), maxEntries))) {
            scope = scope(userId);
            if (scope == JourneyConsent.Scope.NONE)
                return new Summary("CONSENT_REQUIRED", read, signals, topics, skipped, failed, true);
            var input = journal.loadForPatterns(userId, candidate.entryId(), candidate.contentVersion());
            if (input == null) { skipped++; continue; }
            long started = System.nanoTime();
            PatternExtractor.Result result = extractor.read(input.title(), input.plainText());
            store.recordUsage(userId, result, Duration.ofNanos(System.nanoTime() - started).toMillis(), clock.instant());
            // Stop on provider failure (including quota/cooldown); do not spend a request for every pending entry.
            if (!result.succeeded())
                return new Summary("READER_FAILED", read, signals, topics, skipped, 1, true);
            var acceptedSignals = PatternSignalValidator.accept(result.signals(), input.title(), input.plainText());
            var acceptedTopics = scope == JourneyConsent.Scope.JOURNEY
                    ? TopicValidator.accept(result.topics(), input.title(), input.plainText()) : null;
            var stored = new PatternExtractor.Result(true, result.signals(), result.topics(),
                    TopicValidator.entryValence(result.entryValence()), result.provider(), result.model(),
                    result.version(), result.inputTokens(), result.outputTokens(), result.estimatedCostUsd());
            if (store.saveReading(userId, candidate, TAXONOMY_VERSION, stored, acceptedSignals, acceptedTopics,
                    clock.instant())) {
                read++;
                signals += acceptedSignals.size();
                topics += acceptedTopics == null ? 0 : acceptedTopics.size();
            } else skipped++;
        }
        return new Summary("OK", read, signals, topics, skipped, failed, pending.size() > maxEntries);
    }

    private JourneyConsent.Scope scope(UUID userId) {
        if (!users.isConsentGranted(userId, "AI_PROCESSING")) return JourneyConsent.Scope.NONE;
        return JourneyConsent.scope(users.consents(userId));
    }
}
