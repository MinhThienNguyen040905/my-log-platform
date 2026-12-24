package com.mylog.insight.application;

import com.mylog.analysis.application.FadedCheckPrompt;
import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.JourneyReadService;
import com.mylog.analysis.application.ThinkingPatternTaxonomy;
import com.mylog.analysis.application.TopicGroupingAi;
import com.mylog.insight.domain.JourneyCardRules;
import com.mylog.insight.domain.JourneyCardRules.Candidate;
import com.mylog.insight.domain.JourneyCardRules.Type;
import com.mylog.journal.application.JournalAnalysisAccess;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Journey cards (spec/15 §4–§5, B3–B6) of one user for one night: EMOTION_LINK, thinking-pattern and FADED cards
 * under shared display rules, their wording from templates, and the follow-up of cards with a plan. Runs only at
 * journey consent scope (THINKING_PATTERNS document {@code jr-v1}); a lower scope keeps the 06 behaviour.
 * <p>
 * The nightly run may ask the provider about FADED candidates, outside any database transaction and only after
 * checking AI_PROCESSING and journey consent again right before the call; the answer is kept and asked again
 * after {@link #FADED_RECHECK_DAYS} days. A manual refresh never calls a provider and uses stored answers only.
 * A window with a HIGH/CRITICAL entry removes every live card and shows none.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class JourneyCardService {
    public static final int FADED_RECHECK_DAYS = 7;
    /** Enough history for FADED (90 days) and the 28 days before a plan that started up to 28 days ago. */
    static final int LOAD_DAYS = JourneyCardRules.FADED_HISTORY_DAYS + 2 * JourneyCardRules.PROGRESS_DAYS;
    static final String LABEL_PLACEHOLDER = "chủ đề";

    public record Summary(String status, int created, int updated, int superseded, int fadedChecks, int followUps) {
        static Summary of(String status) { return new Summary(status, 0, 0, 0, 0, 0); }
    }

    /** Texts of the three-week plan started from a card (spec/15 §5); {@code existingGoal} when already started. */
    public record PlanText(String goalTitle, String goalDescription, String habit, UUID existingGoal) {}

    private final JourneyCardStore store;
    private final DailyAggregateSource source;
    private final UserProfileUseCase users;
    private final ObjectProvider<TopicGroupingAi> ai;
    private final JournalAnalysisAccess journal;
    private final TransactionTemplate transactions;
    private final Clock clock;

    public JourneyCardService(JourneyCardStore store, DailyAggregateSource source, UserProfileUseCase users,
                              ObjectProvider<TopicGroupingAi> ai, JournalAnalysisAccess journal,
                              TransactionTemplate transactions, Clock clock) {
        this.store = store; this.source = source; this.users = users; this.ai = ai; this.journal = journal;
        this.transactions = transactions; this.clock = clock;
    }

    /** Live cards of every type as the API shows them (spec/15 §7.4). Callers check the consent scope. */
    public List<com.mylog.insight.application.query.ThinkingPatternView> list(UUID userId) {
        return store.active(userId).stream().map(JourneyCardService::view).toList();
    }

    /** Plan texts for a live card of the user, if it exists. */
    public java.util.Optional<PlanText> planText(UUID userId, UUID cardId) {
        return store.findActive(userId, cardId).map(card -> {
            List<String> steps = JourneyCardTexts.steps(card.type(), card.code());
            // One line: self-care text rejects control characters, including line breaks.
            return new PlanText(JourneyCardTexts.planGoal(card.type(), card.label(), card.code()),
                    "Tuần 1: " + steps.get(0) + " Tuần 2: " + steps.get(1) + " Tuần 3: " + steps.get(2),
                    JourneyCardTexts.planHabit(card.code()), card.planGoalId());
        });
    }

    static com.mylog.insight.application.query.ThinkingPatternView view(JourneyCardStore.CardRow card) {
        Type type = card.type();
        var progress = card.progress() == null || !JourneyCardRules.tracked(type) ? null
                : new com.mylog.insight.application.query.ThinkingPatternView.Progress(card.progress().verdict(),
                card.progress().beforeHits(), card.progress().beforeTotal(), card.progress().afterHits(),
                card.progress().afterTotal(), card.progress().completed(), card.progress().checkedOn(),
                JourneyCardTexts.progress(type, card.label(), card.code(), card.progress().verdict(),
                        card.progress().beforeHits(), card.progress().beforeTotal(), card.progress().afterHits(),
                        card.progress().afterTotal(), card.progress().completed()));
        Integer hits = card.hitCount() != null ? card.hitCount() : card.entryCount();
        return new com.mylog.insight.application.query.ThinkingPatternView(card.id(), card.code(),
                JourneyCardTexts.title(type, card.code()), card.narrative(),
                card.code() == null ? null : ThinkingPatternTexts.of(card.code()).explanation(),
                JourneyCardTexts.steps(type, card.code()),
                card.quotes().stream().map(q -> new com.mylog.insight.application.query.ThinkingPatternView.Quote(
                        q.text(), q.date())).toList(),
                card.entryCount(), card.weekCount(), card.periodStart(), card.periodEnd(), card.feedback(),
                card.planGoalId(), card.planStartedAt(), card.generatedBy(), card.knowledgeVersionId(),
                card.knowledgeVersionId() != null, card.createdAt(), card.updatedAt(), type.cardType(),
                type.direction(), card.label(),
                new com.mylog.insight.application.query.ThinkingPatternView.Stats(hits, card.entryCount(),
                        card.baseRate(), card.silenceDays()), progress);
    }

    /** Nightly run for the user's local date {@code today}; may call the provider for FADED candidates. */
    public Summary run(UUID userId, LocalDate today) {
        return run(userId, today, true);
    }

    /** Manual refresh from stored data only; never calls a provider. Joins the caller's transaction if any. */
    public Summary refresh(UUID userId, LocalDate today) {
        return run(userId, today, false);
    }

    private Summary run(UUID userId, LocalDate today, boolean askProvider) {
        if (JourneyConsent.scope(users.consents(userId)) != JourneyConsent.Scope.JOURNEY)
            return Summary.of("CONSENT_REQUIRED");
        String timezone = source.timezone(userId);
        if (source.hasElevatedRisk(userId, today.minusDays(JourneyCardRules.WINDOW_DAYS - 1L), today))
            return transactions.execute(status -> removeAll(userId, today, timezone));
        int asked = askProvider ? askFaded(userId, today, timezone) : 0;
        return transactions.execute(status -> apply(userId, today, timezone, asked));
    }

    private Summary removeAll(UUID userId, LocalDate today, String timezone) {
        store.lock(userId);
        List<UUID> live = store.load(userId, today, today, JourneyReadService.TAXONOMY_VERSION, timezone).cards().stream()
                .filter(c -> "ACTIVE".equals(c.card().status())).map(c -> c.card().id()).toList();
        store.supersede(userId, live, clock.instant());
        return new Summary("SAFETY_BLOCKED", 0, 0, live.size(), 0, 0);
    }

    // ------------------------------------------------------------------ FADED provider check (outside transactions)

    private int askFaded(UUID userId, LocalDate today, String timezone) {
        TopicGroupingAi provider = ai.getIfAvailable();
        if (provider == null) return 0;
        var snapshot = transactions.execute(status -> store.load(userId, from(today), today,
                JourneyReadService.TAXONOMY_VERSION, timezone));
        var probes = JourneyCardRules.fadedProbes(snapshot.input());
        if (probes.isEmpty()) return 0;
        Map<String, JourneyCardStore.FadedCheck> checks = latestChecks(store.fadedChecks(userId));
        int calls = 0;
        for (var probe : probes) {
            var known = checks.get(probe.groupId() + "|" + probe.lastMention());
            if (known != null && ChronoUnit.DAYS.between(known.checkedOn(), today) < FADED_RECHECK_DAYS) continue;
            // Consent is checked again right before every provider call.
            if (!users.isConsentGranted(userId, "AI_PROCESSING")
                    || JourneyConsent.scope(users.consents(userId)) != JourneyConsent.Scope.JOURNEY) break;
            var name = store.groupName(userId, probe.groupId());
            if (name.isEmpty()) continue;
            String prompt = prompt(userId, name.get(), probe);
            long started = System.nanoTime();
            var result = provider.faded(prompt);
            calls++;
            store.recordUsage(userId, "FADED_CHECK", result, (System.nanoTime() - started) / 1_000_000, clock.instant());
            if (!result.succeeded() || result.items().size() != 1) continue;
            var answer = result.items().getFirst();
            store.saveFadedCheck(userId, new JourneyCardStore.FadedCheck(probe.groupId(), probe.lastMention(), today,
                    answer.kind(), answer.stillMentioned()), result.version(), clock.instant());
        }
        return calls;
    }

    private String prompt(UUID userId, String groupName, JourneyCardRules.FadedProbe probe) {
        var shown = probe.mentions().subList(0, Math.min(FadedCheckPrompt.MAX_MENTIONS, probe.mentions().size()));
        var texts = store.topicTexts(userId, shown.stream().map(JourneyCardRules.Topic::signalId).toList());
        List<FadedCheckPrompt.Mention> mentions = new ArrayList<>();
        for (var topic : shown) {
            var text = texts.get(topic.signalId());
            if (text != null) mentions.add(new FadedCheckPrompt.Mention(text.subject(), text.quote()));
        }
        var later = probe.laterEntries();
        List<String> laterTexts = new ArrayList<>();
        for (var entry : later.subList(Math.max(0, later.size() - FadedCheckPrompt.MAX_LATER), later.size())) {
            var input = journal.loadForPatterns(userId, entry.id(), entry.contentVersion());
            if (input != null && input.plainText() != null) laterTexts.add(input.plainText());
        }
        return FadedCheckPrompt.build(groupName, mentions, laterTexts);
    }

    private static Map<String, JourneyCardStore.FadedCheck> latestChecks(List<JourneyCardStore.FadedCheck> checks) {
        Map<String, JourneyCardStore.FadedCheck> out = new HashMap<>();
        for (var c : checks)
            out.merge(c.groupId() + "|" + c.lastMention(), c, (a, b) -> b.checkedOn().isAfter(a.checkedOn()) ? b : a);
        return out;
    }

    // ------------------------------------------------------------------ the night's cards (one transaction)

    private Summary apply(UUID userId, LocalDate today, String timezone, int asked) {
        store.lock(userId);
        var snapshot = store.load(userId, from(today), today, JourneyReadService.TAXONOMY_VERSION, timezone);
        var input = snapshot.input();
        Map<String, JourneyCardStore.FadedCheck> checks = latestChecks(store.fadedChecks(userId));
        Map<UUID, JourneyCardRules.FadedVerdict> verdicts = new HashMap<>();
        for (var probe : JourneyCardRules.fadedProbes(input)) {
            var check = checks.get(probe.groupId() + "|" + probe.lastMention());
            if (check != null)
                verdicts.put(probe.groupId(), new JourneyCardRules.FadedVerdict(check.kind(), check.stillMentioned()));
        }
        var candidates = JourneyCardRules.candidates(input, verdicts);
        var cards = snapshot.cards();
        var plan = JourneyCardRules.plan(input, candidates, cards.stream().map(JourneyCardStore.StoredCard::card).toList());
        var now = clock.instant();
        Map<UUID, JourneyCardStore.StoredCard> byId = new HashMap<>();
        cards.forEach(c -> byId.put(c.card().id(), c));

        Set<UUID> gone = new HashSet<>();
        plan.supersedes().forEach(s -> gone.add(s.cardId()));
        store.supersede(userId, List.copyOf(gone), now);
        for (var retarget : plan.retargets())
            if (!gone.contains(retarget.cardId())) store.retarget(userId, retarget.cardId(), retarget.groupId(), now);
        int updated = 0;
        Map<UUID, Type> types = new HashMap<>();
        for (var update : plan.updates()) {
            if (gone.contains(update.cardId())) continue;
            var stored = byId.get(update.cardId());
            Candidate c = update.candidate();
            if (!JourneyCardTexts.problems(sentence(c, LABEL_PLACEHOLDER), steps(c)).isEmpty()) continue;
            store.update(userId, update.cardId(), write(c, stored.label(), today, timezone, now), now);
            types.put(update.cardId(), c.type());
            updated++;
        }
        for (var silence : plan.silences()) {
            if (gone.contains(silence.cardId())) continue;
            var stored = byId.get(silence.cardId());
            store.refreshSilence(userId, silence.cardId(), silence.silenceDays(), JourneyCardTexts.narrative(Type.FADED,
                    stored.label(), null, 0, 0, 0, silence.silenceDays()), now);
            updated++;
        }
        int created = 0;
        if (plan.create().isPresent()) {
            Candidate c = plan.create().get();
            String label = c.type().topical() ? store.groupName(userId, c.groupId()).orElse(null) : null;
            boolean labelled = !c.type().topical() || label != null && !label.isBlank();
            if (labelled && JourneyCardTexts.problems(sentence(c, LABEL_PLACEHOLDER), steps(c)).isEmpty()) {
                store.create(userId, ThinkingPatternTaxonomy.VERSION, write(c, label, today, timezone, now), now);
                created++;
            }
        }

        int followUps = 0;
        for (var stored : cards) {
            var card = stored.card();
            if (!"ACTIVE".equals(card.status()) || gone.contains(card.id()) || !card.hasPlan() || stored.progressFinal()
                    || stored.planStartedOn() == null) continue;
            Type type = types.getOrDefault(card.id(), card.type());
            if (!JourneyCardRules.tracked(type)) continue;
            var followed = new JourneyCardRules.Card(card.id(), type, card.code(), card.groupId(), card.storedGroupId(),
                    card.status(), card.feedback(), card.feedbackOn(), true, card.createdOn(), card.supersededOn(),
                    card.evidenceEntries());
            store.saveProgress(userId, card.id(), today, JourneyCardRules.progress(input, followed, stored.planStartedOn()), now);
            followUps++;
        }
        return new Summary("OK", created, updated, gone.size(), asked, followUps);
    }

    private static LocalDate from(LocalDate today) {
        return today.minusDays(LOAD_DAYS - 1L);
    }

    private static String sentence(Candidate c, String label) {
        return JourneyCardTexts.narrative(c.type(), label, c.code(), c.total(), c.hits(), c.weekCount(), c.silenceDays());
    }

    private static List<String> steps(Candidate c) {
        return JourneyCardTexts.steps(c.type(), c.code());
    }

    private JourneyCardStore.Write write(Candidate c, String label, LocalDate today, String timezone, java.time.Instant now) {
        boolean el = c.type().topical() && c.type() != Type.FADED;
        return new JourneyCardStore.Write(c.type(), c.code(), c.groupId(), label, c.periodStart(), today, timezone,
                c.total(), c.weekCount(), c.averageConfidence(), c.type() == Type.TP ? null : c.hits(),
                el ? c.baseRate() : null, c.silenceDays(), sentence(c, label),
                store.approvedKnowledgeVersion(JourneyCardTexts.knowledgeTopic(c.type(), c.code()), "vi", now).orElse(null),
                c.topicSignals(), Set.copyOf(c.quoteTopicSignals()), c.thoughtSignals(), Set.copyOf(c.quoteThoughtSignals()));
    }
}
