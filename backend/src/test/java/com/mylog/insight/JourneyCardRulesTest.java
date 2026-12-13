package com.mylog.insight;

import com.mylog.insight.domain.JourneyCardRules;
import com.mylog.insight.domain.JourneyCardRules.Candidate;
import com.mylog.insight.domain.JourneyCardRules.Card;
import com.mylog.insight.domain.JourneyCardRules.FadedVerdict;
import com.mylog.insight.domain.JourneyCardRules.Type;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Journey card rules (spec/15 §4) on synthetic in-memory data; mirrors the cases of pattern-lab cards/progress. */
class JourneyCardRulesTest {
    static final LocalDate NIGHT = LocalDate.of(2026, 12, 1);
    static final String PG = "PROCRASTINATION_GUILT";
    static final String AN = "ALL_OR_NOTHING";

    final List<JourneyCardRules.Entry> entries = new ArrayList<>();
    final List<JourneyCardRules.Topic> topics = new ArrayList<>();
    final List<JourneyCardRules.Thought> thoughts = new ArrayList<>();
    final Map<String, UUID> groups = new HashMap<>();
    int seq;

    // ------------------------------------------------------------------ candidates

    @Test void negativeTopicWithRecurringThoughtBecomesTheStrongestCandidate() {
        for (int d : new int[]{1, 6, 11, 16, 22, 27}) entry(d, d % 2 == 0 ? PG : null, topic("họp", -2));
        entry(2, PG, topic("chạy", 2));
        for (int d : new int[]{9, 17, 25}) entry(d, null, topic("chạy", 2));

        var candidates = JourneyCardRules.candidates(input(), Map.of());
        Candidate meeting = candidates.get("G:" + group("họp"));
        assertEquals(Type.EL_NEG_THOUGHT, meeting.type());
        assertEquals(PG, meeting.code());
        assertEquals(6, meeting.hits());
        assertEquals(6, meeting.total());
        assertEquals(new BigDecimal("0.1667"), meeting.baseRate(), "(0 negative of 4 other mentions + 1) / (4 + 2)");
        assertEquals(3, meeting.thoughtSignals().size(), "days 6, 16 and 22 carry the thought");
        assertEquals(2, meeting.quoteThoughtSignals().size() + meeting.quoteTopicSignals().size());
        assertEquals(Type.EL_POS, candidates.get("G:" + group("chạy")).type());
        assertEquals(Type.TP, candidates.get("C:" + PG).type());
    }

    @Test void aMoodThatIsEverywhereIsNotAboveTheBaseline() {
        for (int d : new int[]{1, 6, 11, 16, 22, 27}) entry(d, null, topic("vườn", 2));
        for (int d : new int[]{2, 7, 12, 17, 23, 28}) entry(d, null, topic("nấu ăn", 2));
        assertTrue(JourneyCardRules.candidates(input(), Map.of()).isEmpty());
    }

    @Test void oneHardWeekIsNotAPattern() {
        for (int d : new int[]{1, 3, 5, 7, 9}) entry(d, null, topic("họp", -2));
        for (int d : new int[]{2, 12, 22}) entry(d, null, topic("chạy", 1));
        assertFalse(JourneyCardRules.candidates(input(), Map.of()).containsKey("G:" + group("họp")));
    }

    @Test void fadedNeedsStatisticsAndARoutineThatIsNoLongerMentioned() {
        for (int d : new int[]{80, 70, 60, 50}) entry(d, null, topic("bơi", 2));
        for (int d : new int[]{25, 20, 15, 10, 5, 1}) entry(d, null, topic("báo cáo", 0));

        var probes = JourneyCardRules.fadedProbes(input());
        assertEquals(1, probes.size());
        assertEquals(50, probes.getFirst().silenceDays());
        assertEquals(6, probes.getFirst().laterEntries().size());
        assertEquals(NIGHT.minusDays(50), probes.getFirst().lastMention());

        UUID swim = group("bơi");
        assertTrue(JourneyCardRules.candidates(input(), Map.of()).isEmpty(), "no answer yet, no card");
        assertTrue(JourneyCardRules.candidates(input(), Map.of(swim, new FadedVerdict("EVENT", false))).isEmpty());
        assertTrue(JourneyCardRules.candidates(input(), Map.of(swim, new FadedVerdict("ROUTINE", true))).isEmpty());
        Candidate faded = JourneyCardRules.candidates(input(), Map.of(swim, new FadedVerdict("ROUTINE", false))).get("G:" + swim);
        assertEquals(Type.FADED, faded.type());
        assertEquals(50, faded.silenceDays());
        assertEquals(4, faded.hits());
    }

    @Test void fadedNeedsRegularMentionsAndWritingDuringTheSilence() {
        for (int d : new int[]{85, 60, 55, 50}) entry(d, null, topic("bơi", 2));  // a 25-day gap
        for (int d : new int[]{25, 20, 15, 10, 5, 1}) entry(d, null, topic("báo cáo", 0));
        assertTrue(JourneyCardRules.fadedProbes(input()).isEmpty());

        reset();
        for (int d : new int[]{80, 70, 60, 50}) entry(d, null, topic("bơi", 2));
        for (int d : new int[]{20, 10, 1}) entry(d, null, topic("báo cáo", 0));  // only 3 entries since
        assertTrue(JourneyCardRules.fadedProbes(input()).isEmpty());
    }

    // ------------------------------------------------------------------ display rules

    @Test void oneNewCardAtATimeByPriority() {
        negativeAndPositiveTopics();
        var candidates = JourneyCardRules.candidates(input(), Map.of());
        var plan = JourneyCardRules.plan(input(), candidates, List.of());
        assertEquals(Type.EL_NEG, plan.create().orElseThrow().type());

        Card recent = card(Type.EL_POS, "chạy", null, "SUPERSEDED", 3, false, Set.of());
        assertTrue(JourneyCardRules.plan(input(), candidates, List.of(recent)).create().isEmpty(), "one new card every 7 days");
    }

    @Test void atMostThreeLiveCards() {
        negativeAndPositiveTopics();
        List<Card> live = List.of(card(Type.TP, null, "SHOULD_STATEMENTS", "ACTIVE", 40, true, Set.of()),
                card(Type.TP, null, "MIND_READING", "ACTIVE", 40, true, Set.of()),
                card(Type.TP, null, "RUMINATION", "ACTIVE", 40, true, Set.of()));
        var plan = JourneyCardRules.plan(input(), JourneyCardRules.candidates(input(), Map.of()), live);
        assertTrue(plan.create().isEmpty());
        assertTrue(plan.supersedes().isEmpty(), "cards with a plan stay");
    }

    @Test void negativeTopicCardWithTheSameThoughtUpgradesTheThinkingCard() {
        List<UUID> meetings = new ArrayList<>();
        for (int d : new int[]{1, 6, 11, 16, 22, 27}) meetings.add(entry(d, PG, topic("họp", -2)));
        for (int d : new int[]{2, 9, 17, 25}) entry(d, null, topic("chạy", 1));
        Card thinking = card(Type.TP, null, PG, "ACTIVE", 20, false, new HashSet<>(meetings));

        var plan = JourneyCardRules.plan(input(), JourneyCardRules.candidates(input(), Map.of()), List.of(thinking));
        assertTrue(plan.supersedes().contains(new JourneyCardRules.Supersede(thinking.id(), "UPGRADED")));
        Candidate created = plan.create().orElseThrow();
        assertEquals(Type.EL_NEG_THOUGHT, created.type());
        assertEquals(PG, created.code());
    }

    @Test void aThoughtAlreadyShownIsNotShownTwice() {
        for (int d : new int[]{1, 6, 11, 16, 22, 27}) entry(d, AN, topic("họp", -2));
        for (int d : new int[]{3, 8, 13, 18, 24, 28}) entry(d, AN, topic("nhà", -2));
        // Enough positive mentions elsewhere that two negative topics do not lift each other's baseline too far.
        for (int d : new int[]{2, 4, 5, 7, 9, 10, 12, 14, 15, 17, 19, 20, 23, 25, 26, 29}) entry(d, null, topic("chạy", 2));
        UUID meeting = group("họp");
        Set<UUID> meetingEntries = new HashSet<>();
        topics.stream().filter(t -> meeting.equals(t.groupId())).forEach(t -> meetingEntries.add(t.entryId()));
        Card live = card(Type.EL_NEG_THOUGHT, "họp", AN, "ACTIVE", 30, false, meetingEntries);

        var plan = JourneyCardRules.plan(input(), JourneyCardRules.candidates(input(), Map.of()), List.of(live));
        Candidate created = plan.create().orElseThrow();
        assertEquals(group("nhà"), created.groupId());
        assertEquals(Type.EL_NEG, created.type(), "the code stays on the older card");
        assertNull(created.code());
    }

    @Test void liveCardsStayWhileLooselySupportedThenWaitThirtyDays() {
        for (int d : new int[]{3, 12}) entry(d, null, topic("họp", -1));
        entry(20, null, topic("họp", 1));
        for (int d : new int[]{2, 9, 17, 25}) entry(d, null, topic("chạy", 0));
        Card live = card(Type.EL_NEG, "họp", null, "ACTIVE", 40, false, Set.of());
        var plan = JourneyCardRules.plan(input(), JourneyCardRules.candidates(input(), Map.of()), List.of(live));
        assertTrue(plan.supersedes().isEmpty(), "2 of 3 mentions still negative");

        reset();
        entry(3, null, topic("họp", -1));
        for (int d : new int[]{12, 20}) entry(d, null, topic("họp", 1));
        live = card(Type.EL_NEG, "họp", null, "ACTIVE", 40, false, Set.of());
        plan = JourneyCardRules.plan(input(), JourneyCardRules.candidates(input(), Map.of()), List.of(live));
        assertEquals(List.of(new JourneyCardRules.Supersede(live.id(), "SUPERSEDED")), plan.supersedes());
    }

    @Test void hiddenQuietAndRetiredKeysDoNotReturn() {
        negativeAndPositiveTopics();
        var candidates = JourneyCardRules.candidates(input(), Map.of());
        candidates.remove("G:" + group("chạy"));
        assertTrue(JourneyCardRules.plan(input(), candidates,
                List.of(card(Type.EL_NEG, "họp", null, "HIDDEN", 100, false, Set.of()))).create().isEmpty());
        Card notReally = new Card(UUID.randomUUID(), Type.EL_NEG, null, group("họp"), group("họp"), "SUPERSEDED",
                "NOT_REALLY", NIGHT.minusDays(59), false, NIGHT.minusDays(100), NIGHT.minusDays(59), Set.of());
        assertTrue(JourneyCardRules.plan(input(), candidates, List.of(notReally)).create().isEmpty());
        Card retired = new Card(UUID.randomUUID(), Type.EL_NEG, null, group("họp"), group("họp"), "SUPERSEDED",
                null, null, false, NIGHT.minusDays(100), NIGHT.minusDays(29), Set.of());
        assertTrue(JourneyCardRules.plan(input(), candidates, List.of(retired)).create().isEmpty());
        Card longAgo = new Card(UUID.randomUUID(), Type.EL_NEG, null, group("họp"), group("họp"), "SUPERSEDED",
                null, null, false, NIGHT.minusDays(100), NIGHT.minusDays(30), Set.of());
        assertTrue(JourneyCardRules.plan(input(), candidates, List.of(longAgo)).create().isPresent());
    }

    @Test void cardsFollowMergesAndKeepTheOneWithAPlan() {
        negativeAndPositiveTopics();
        UUID kept = group("họp"), merged = UUID.randomUUID();
        Card older = new Card(UUID.randomUUID(), Type.EL_NEG, null, kept, kept, "ACTIVE", null, null, false,
                NIGHT.minusDays(40), null, Set.of());
        Card withPlan = new Card(UUID.randomUUID(), Type.EL_NEG, null, kept, merged, "ACTIVE", null, null, true,
                NIGHT.minusDays(20), null, Set.of());
        var plan = JourneyCardRules.plan(input(), JourneyCardRules.candidates(input(), Map.of()), List.of(older, withPlan));
        assertEquals(List.of(new JourneyCardRules.Supersede(older.id(), "MERGED")), plan.supersedes());
        assertEquals(List.of(new JourneyCardRules.Retarget(withPlan.id(), kept)), plan.retargets());
        assertEquals(withPlan.id(), plan.updates().getFirst().cardId());
    }

    @Test void aTopicCardWithoutItsGroupIsRetired() {
        Card orphan = new Card(UUID.randomUUID(), Type.FADED, null, null, null, "ACTIVE", null, null, false,
                NIGHT.minusDays(40), null, Set.of());
        var plan = JourneyCardRules.plan(input(), Map.of(), List.of(orphan));
        assertEquals(List.of(new JourneyCardRules.Supersede(orphan.id(), "ORPHANED")), plan.supersedes());
    }

    @Test void aFadedCardStaysWhileSilentAndItsSilenceGrows() {
        for (int d : new int[]{80, 70, 60, 50}) entry(d, null, topic("bơi", 2));
        for (int d : new int[]{25, 20, 15, 10, 5, 1}) entry(d, null, topic("báo cáo", 0));
        Card faded = card(Type.FADED, "bơi", null, "ACTIVE", 10, false, Set.of());
        var plan = JourneyCardRules.plan(input(), Map.of(), List.of(faded));
        assertEquals(List.of(new JourneyCardRules.Silence(faded.id(), 50)), plan.silences());

        entry(2, null, topic("bơi", 2));
        plan = JourneyCardRules.plan(input(), Map.of(), List.of(faded));
        assertEquals(List.of(new JourneyCardRules.Supersede(faded.id(), "SUPERSEDED")), plan.supersedes(),
                "mentioned again after the card appeared");
    }

    // ------------------------------------------------------------------ follow-up

    @Test void followUpComparesFourWeeksBeforeWithSinceThePlanStarted() {
        LocalDate start = NIGHT.minusDays(27);
        for (int i = 0; i < 7; i++) entry(28 + 3 * i, null, topic("họp", -2));            // before: 7/7 negative
        for (int i = 0; i < 7; i++) entry(3 * i + 1, null, topic("họp", i == 0 ? -1 : 1));  // after: 1/7
        Card card = card(Type.EL_NEG, "họp", null, "ACTIVE", 40, true, Set.of());
        var progress = JourneyCardRules.progress(input(), card, start);
        assertEquals("TOT_LEN", progress.verdict());
        assertEquals(7, progress.beforeTotal());
        assertEquals(1, progress.afterHits());
        assertTrue(progress.done());
        assertEquals(new BigDecimal("0.002331"), progress.pValue(), "7/3003");

        var early = JourneyCardRules.progress(input(), card, NIGHT.minusDays(2));
        assertEquals("CHUA_DU", early.verdict());
        assertFalse(early.done());
        assertNull(early.pValue());
    }

    @Test void followUpWithoutChangeSaysNotYet() {
        for (int i = 0; i < 7; i++) entry(28 + 3 * i, null, topic("họp", -2));
        for (int i = 0; i < 7; i++) entry(3 * i + 1, null, topic("họp", -1));
        var progress = JourneyCardRules.progress(input(), card(Type.EL_NEG, "họp", null, "ACTIVE", 40, true, Set.of()),
                NIGHT.minusDays(27));
        assertEquals("CHUA_DOI", progress.verdict());
    }

    @Test void thinkingCardFollowUpCountsEntriesWithTheCode() {
        for (int i = 0; i < 6; i++) entry(28 + 3 * i, PG, topic("họp", 0));
        for (int i = 0; i < 6; i++) entry(3 * i + 1, null, topic("họp", 0));
        var progress = JourneyCardRules.progress(input(), card(Type.TP, null, PG, "ACTIVE", 40, true, Set.of()),
                NIGHT.minusDays(27));
        assertEquals(6, progress.beforeHits());
        assertEquals(0, progress.afterHits());
        assertEquals("TOT_LEN", progress.verdict());
    }

    @Test void statistics() {
        assertEquals(0.125, JourneyCardRules.binomialTail(3, 3, 0.5), 1e-12);
        assertEquals(0.5, JourneyCardRules.binomialTail(2, 3, 0.5), 1e-12);
        assertEquals(1.0, JourneyCardRules.binomialTail(0, 5, 0.3), 1e-12);
        assertEquals(7 / 3003.0, JourneyCardRules.fisherLess(7, 0, 1, 6), 1e-12);
        assertEquals(1.0, JourneyCardRules.fisherLess(0, 5, 0, 5), 1e-12);
    }

    // ------------------------------------------------------------------ fixtures

    private void negativeAndPositiveTopics() {
        for (int d : new int[]{1, 6, 11, 16, 22, 27}) entry(d, null, topic("họp", -2));
        for (int d : new int[]{2, 9, 17, 25}) entry(d, null, topic("chạy", 2));
    }

    private record T(String group, int valence) {}

    private static T topic(String group, int valence) { return new T(group, valence); }

    private UUID entry(int daysAgo, String thought, T... ts) {
        UUID id = id();
        LocalDate date = NIGHT.minusDays(daysAgo);
        entries.add(new JourneyCardRules.Entry(id, date, 1));
        for (int i = 0; i < ts.length; i++)
            topics.add(new JourneyCardRules.Topic(id(), id, date, group(ts[i].group()), ts[i].valence(), i, true));
        if (thought != null) thoughts.add(new JourneyCardRules.Thought(id(), id, date, thought, new BigDecimal("0.8000")));
        return id;
    }

    private UUID group(String name) {
        return groups.computeIfAbsent(name, k -> id());
    }

    private Card card(Type type, String group, String code, String status, int createdDaysAgo, boolean plan, Set<UUID> evidence) {
        UUID g = group == null ? null : group(group);
        return new Card(id(), type, code, g, g, status, null, null, plan, NIGHT.minusDays(createdDaysAgo),
                "SUPERSEDED".equals(status) ? NIGHT.minusDays(createdDaysAgo) : null, evidence);
    }

    private JourneyCardRules.Input input() {
        return new JourneyCardRules.Input(NIGHT, entries, topics, thoughts);
    }

    private void reset() {
        entries.clear(); topics.clear(); thoughts.clear();
    }

    private UUID id() {
        return new UUID(0x0190000000007000L, ++seq);
    }
}
