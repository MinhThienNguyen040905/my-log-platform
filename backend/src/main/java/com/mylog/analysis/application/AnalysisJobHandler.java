package com.mylog.analysis.application;

import com.mylog.journal.application.JournalAnalysisAccess;
import com.mylog.identity.application.IdentityService;
import com.mylog.safety.application.SafetyAnalysisPermission;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "mylog.jobs", name = "enabled", havingValue = "true")
public class AnalysisJobHandler {
    public enum Outcome { SUCCEEDED, STALE, POLICY_BLOCKED, CONSENT_REQUIRED }

    private final JournalAnalysisAccess journal;
    private final IdentityService identity;
    private final UserProfileUseCase users;
    private final SafetyAnalysisPermission safety;
    private final JournalAnalyzer analyzer;
    private final EmotionClassifier emotions;
    private final AnalysisStore store;
    private final TransactionTemplate tx;
    private final Clock clock;

    public AnalysisJobHandler(JournalAnalysisAccess journal, IdentityService identity, UserProfileUseCase users,
                              SafetyAnalysisPermission safety, JournalAnalyzer analyzer, EmotionClassifier emotions,
                              AnalysisStore store, TransactionTemplate tx, Clock clock) {
        this.journal = journal; this.identity=identity; this.users = users; this.safety = safety; this.analyzer = analyzer;
        this.emotions = emotions; this.store = store; this.tx = tx; this.clock = clock;
    }

    public Outcome process(UUID jobId, String workerId, UUID userId, UUID entryId, int contentVersion) {
        Preparation preparation = tx.execute(s -> prepare(userId, entryId, contentVersion));
        if (preparation.outcome != null) return preparation.outcome;
        long start = System.nanoTime();
        String title = preparation.input.title();
        String text = preparation.input.plainText();
        // Internal emotions first: if the service is down the job retries without spending a provider call.
        EmotionClassifier.Result internal = emotions.enabled() ? emotions.classify(classifierText(title, text)) : null;
        JournalAnalyzer.Result analyzed = analyzer.analyze(title, text);
        JournalAnalyzer.Result result = internal == null ? analyzed : withEmotions(analyzed, internal.emotions());
        AnalysisOutputValidator.validate(result);
        String emotionModel = internal == null ? null : internal.modelVersion();
        long latency = Duration.ofNanos(System.nanoTime() - start).toMillis();
        return tx.execute(s -> finish(jobId, workerId, userId, entryId, contentVersion, result, emotionModel, latency));
    }

    private static String classifierText(String title, String text) {
        return title == null || title.isBlank() ? text : title + "\n" + text;
    }

    private static JournalAnalyzer.Result withEmotions(JournalAnalyzer.Result r, java.util.List<JournalAnalyzer.ScoredCode> e) {
        return new JournalAnalyzer.Result(r.sentiment(), r.sentimentScore(), e, r.topics(), r.reflection(), r.provider(),
                r.model(), r.modelVersion(), r.promptVersion(), r.inputTokens(), r.outputTokens(), r.estimatedCostUsd());
    }

    private Preparation prepare(UUID userId, UUID entryId, int version) {
        if (!identity.isActive(userId) || !users.isConsentGranted(userId, "AI_PROCESSING")) {
            journal.cancel(userId, entryId, version, clock.instant());
            return new Preparation(null, Outcome.CONSENT_REQUIRED);
        }
        if (!safety.permits(userId, entryId)) {
            journal.block(userId, entryId, version, clock.instant());
            return new Preparation(null, Outcome.POLICY_BLOCKED);
        }
        JournalAnalysisAccess.Input input = journal.load(userId, entryId, version);
        if (input == null || !journal.start(userId, entryId, version, clock.instant()))
            return new Preparation(null, Outcome.STALE);
        return new Preparation(input, null);
    }

    private Outcome finish(UUID jobId, String workerId, UUID userId, UUID entryId, int version,
                           JournalAnalyzer.Result result, String emotionModel, long latency) {
        if (!store.ownsLease(jobId, workerId, clock.instant())) return Outcome.STALE;
        boolean consent = identity.isActive(userId) && users.isConsentGranted(userId, "AI_PROCESSING");
        boolean permitted = safety.permits(userId, entryId);
        if (!consent) {
            journal.cancel(userId, entryId, version, clock.instant());
            return Outcome.CONSENT_REQUIRED;
        }
        if (!permitted) {
            journal.block(userId, entryId, version, clock.instant());
            return Outcome.POLICY_BLOCKED;
        }
        boolean current = consent && permitted && journal.load(userId, entryId, version) != null;
        String policy = safety.policyVersion(userId, entryId);
        UUID analysisId = store.save(jobId, userId, entryId, version,
                policy == null ? "unknown" : policy, result, emotionModel, latency, current, clock.instant());
        if (!current) {
            if (!permitted) journal.block(userId, entryId, version, clock.instant());
            return Outcome.STALE;
        }
        if (journal.activate(userId, entryId, version, analysisId, clock.instant())) return Outcome.SUCCEEDED;
        store.markStale(analysisId);
        return Outcome.STALE;
    }

    public void terminalFailure(UUID userId, UUID entryId, int version) {
        tx.executeWithoutResult(s -> journal.fail(userId, entryId, version, clock.instant()));
    }

    private record Preparation(JournalAnalysisAccess.Input input, Outcome outcome) {}
}
