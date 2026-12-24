package com.mylog.analysis;

import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.TopicEmbedder;
import com.mylog.analysis.application.TopicGroupStore;
import com.mylog.analysis.application.TopicGroupingAi;
import com.mylog.analysis.application.TopicGroupingService;
import com.mylog.platform.id.UuidV7Generator;
import com.mylog.user.application.UserProfileUseCase;
import com.mylog.user.application.query.ConsentView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.zip.CRC32;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Grouping rules of spec/15 §4 with an in-memory store and scripted provider. Synthetic topics only. */
class TopicGroupingServiceTest {
    static final LocalDate TODAY = LocalDate.of(2026, 12, 13);
    static final UUID USER = UUID.randomUUID();

    MemoryStore store;
    ScriptedAi ai;
    TopicEmbedder embedder;
    UserProfileUseCase users;
    TopicGroupingService service;

    @BeforeEach void setUp() {
        store = new MemoryStore();
        ai = new ScriptedAi();
        embedder = new WordEmbedder();
        users = mock(UserProfileUseCase.class);
        when(users.isConsentGranted(any(), anyString())).thenReturn(true);
        when(users.consents(any())).thenReturn(List.of(
                new ConsentView("THINKING_PATTERNS", JourneyConsent.DOCUMENT_VERSION, true, Instant.EPOCH)));
        service = service(embedder);
    }

    @Test void nothingToDoWithoutNewTopicsAndNoProviderCall() {
        assertEquals("NOTHING_TO_DO", service.run(USER, TODAY).status());
        assertEquals(0, ai.assignPrompts.size() + ai.mergePrompts.size());
    }

    @Test void journeyConsentIsNeeded() {
        when(users.consents(any())).thenReturn(List.of(new ConsentView("THINKING_PATTERNS", "v1", true, Instant.EPOCH)));
        store.topic("họp với sếp", null, TODAY);
        assertEquals("CONSENT_REQUIRED", service.run(USER, TODAY).status());
        assertTrue(store.groups.isEmpty());
    }

    @Test void unrelatedTopicsStartTheirOwnGroupsWithoutAProviderCall() {
        store.topic("họp với sếp", "Sáng họp với sếp.", TODAY.minusDays(2));
        store.topic("tưới cây ban công", "Tưới cây ban công.", TODAY.minusDays(1));
        var summary = service.run(USER, TODAY);
        assertEquals("OK", summary.status());
        assertEquals(2, summary.newGroups());
        assertEquals(List.of("họp với sếp", "tưới cây ban công"), store.names());
        assertTrue(ai.assignPrompts.isEmpty());
    }

    @Test void aSubjectSeenBeforeJoinsItsGroupAndSimilarOnesAreAskedWithRelativeDays() {
        store.topic("họp với sếp", "Sáng họp với sếp.", LocalDate.of(2026, 11, 20));
        service.run(USER, LocalDate.of(2026, 11, 20));
        UUID meetings = store.groups.getFirst().id();

        store.topic("họp với sếp", "Lại họp với sếp.", TODAY.minusDays(3));
        store.topic("họp sếp gấp", "Chiều họp sếp gấp.", TODAY.minusDays(1));
        ai.assign = prompt -> List.of(new TopicGroupingAi.Assignment(0, "G0"));
        var summary = service.run(USER, TODAY);

        assertEquals(2, summary.assigned());
        assertEquals(0, summary.newGroups());
        assertTrue(store.members.stream().allMatch(m -> meetings.equals(m.groupId())));
        String prompt = ai.assignPrompts.getFirst();
        assertTrue(prompt.contains("0. họp sếp gấp — ngày 2 — ứng viên: G0"), prompt);
        assertFalse(prompt.matches("(?s).*20\\d\\d-\\d\\d-\\d\\d.*"), "no dates to the provider");
        assertFalse(prompt.contains(meetings.toString()), "no database ids to the provider");
    }

    @Test void aNewNameEqualToAnExistingGroupJoinsThatGroup() {
        store.topic("tập gym", "Tối tập gym.", TODAY.minusDays(20));
        service.run(USER, TODAY.minusDays(20));
        store.topic("tập tạ ở phòng gym", "Tập tạ ở phòng gym.", TODAY.minusDays(1));
        ai.assign = prompt -> List.of(new TopicGroupingAi.Assignment(0, "new:Tập Gym"));
        service.run(USER, TODAY);
        assertEquals(List.of("tập gym"), store.names());
        assertEquals(1, store.groups.size());
    }

    @Test void anInvalidNewNameFallsBackToTheSubject() {
        store.topic("tập gym", "Tối tập gym.", TODAY.minusDays(20));
        service.run(USER, TODAY.minusDays(20));
        store.topic("tập gym buổi sáng", "Tập gym buổi sáng.", TODAY.minusDays(1));
        ai.assign = prompt -> List.of(new TopicGroupingAi.Assignment(0, "new:mệt mỏi"));
        service.run(USER, TODAY);
        assertEquals(1, ai.assignPrompts.size());
        assertEquals(List.of("tập gym", "tập gym buổi sáng"), store.names());
    }

    @Test void aFailedAssignmentCallStoresNothingAndIsRetriedNextRun() {
        store.topic("tập gym", "Tối tập gym.", TODAY.minusDays(20));
        service.run(USER, TODAY.minusDays(20));
        store.topic("tập gym", "Lại tập gym.", TODAY.minusDays(2));
        store.topic("tập gym buổi sáng", "Tập gym buổi sáng.", TODAY.minusDays(1));
        ai.fail = true;
        assertEquals("FAILED", service.run(USER, TODAY).status());
        assertEquals(2, store.members.stream().filter(m -> m.groupId() == null).count(), "the exact match waits too");
        ai.fail = false;
        ai.assign = prompt -> List.of(new TopicGroupingAi.Assignment(0, "G0"));
        assertEquals("OK", service.run(USER, TODAY).status());
        assertEquals(0, store.members.stream().filter(m -> m.groupId() == null).count());
    }

    @Test void stepsRunOldestFirstAndMergeIntoTheOldestGroupWithTheStoryName() {
        store.topic("mẹ chồng chê món ăn", "Mẹ chồng chê món canh.", TODAY.minusDays(20));
        store.topic("nuôi con theo cách cũ", "Mẹ chồng góp ý chuyện nuôi con.", TODAY.minusDays(10));
        ai.merge = prompt -> prompt.contains("↔") ? List.of(new TopicGroupingAi.Merge(0, "chuyện với mẹ chồng")) : List.of();

        var summary = service.run(USER, TODAY);

        assertEquals("OK", summary.status());
        assertEquals(1, summary.merges());
        assertEquals(1, summary.renames());
        var older = store.groups.get(0);
        var newer = store.groups.get(1);
        assertEquals("chuyện với mẹ chồng", older.name());
        assertEquals("MERGED", newer.status());
        assertEquals(older.id(), newer.mergedIntoId());
        assertTrue(store.members.stream().allMatch(m -> older.id().equals(m.groupId())), "members follow the merge");
        assertEquals(List.of("MERGE:" + TODAY.minusDays(10), "RENAME:" + TODAY.minusDays(10)), store.events);
        assertTrue(ai.mergePrompts.getLast().contains("«Mẹ chồng góp ý chuyện nuôi con.»"), "quotes go with merge");
        assertTrue(store.members.stream().allMatch(m -> m.contextEmbedding() != null), "context vectors are kept");
    }

    @Test void aMergeNameTakenByAnotherGroupIsNotUsed() {
        store.topic("deadline công việc", "Trễ deadline.", TODAY.minusDays(30));
        store.topic("tưới cây", "Tưới cây.", TODAY.minusDays(29));
        store.topic("chạy deadline tới khuya", "Chạy deadline tới khuya.", TODAY.minusDays(2));
        ai.merge = prompt -> {
            int pair = pairIndex(prompt, "\"deadline công việc\"", "\"chạy deadline tới khuya\"");
            return pair < 0 ? List.of() : List.of(new TopicGroupingAi.Merge(pair, "tưới cây"));
        };
        service.run(USER, TODAY);
        assertEquals("deadline công việc", store.groups.getFirst().name(), "name kept: another group has it");
        assertEquals("MERGED", store.groups.get(2).status());
    }

    @Test void aFailedMergeCallKeepsTheAssignments() {
        store.topic("mẹ chồng chê món ăn", "Mẹ chồng chê món canh.", TODAY.minusDays(20));
        store.topic("nuôi con theo cách cũ", "Mẹ chồng góp ý.", TODAY.minusDays(10));
        ai.failMerge = true;
        assertEquals("OK", service.run(USER, TODAY).status());
        assertEquals(2, store.groups.size());
        assertTrue(store.groups.stream().allMatch(g -> "ACTIVE".equals(g.status())));
        assertEquals(0, store.members.stream().filter(m -> m.groupId() == null).count());
    }

    @Test void withoutEmbeddingEveryTopicIsAskedAgainstRecentGroupsAndNothingMerges() {
        service = service(null);
        store.topic("họp với sếp", "Sáng họp với sếp.", TODAY.minusDays(20));
        ai.assign = prompt -> List.of(new TopicGroupingAi.Assignment(0, "new:họp với sếp"));
        service.run(USER, TODAY.minusDays(20));
        store.topic("tưới cây ban công", "Tưới cây.", TODAY.minusDays(1));
        ai.assign = prompt -> List.of(new TopicGroupingAi.Assignment(0, "new:tưới cây"));
        service.run(USER, TODAY);
        assertTrue(ai.assignPrompts.getLast().contains("0. tưới cây ban công — ngày 19 — ứng viên: G0"));
        assertEquals(List.of("họp với sếp", "tưới cây"), store.names());
        assertTrue(ai.mergePrompts.isEmpty());
        assertTrue(store.members.stream().allMatch(m -> m.contextEmbedding() == null));
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private TopicGroupingService service(TopicEmbedder vectors) {
        return new TopicGroupingService(store, provider(ai), provider(vectors), users,
                new UuidV7Generator(Clock.systemUTC(), new SecureRandom()), Clock.fixed(Instant.parse("2026-12-13T02:00:00Z"), ZoneOffset.UTC));
    }

    @SuppressWarnings("unchecked")
    private static <T> ObjectProvider<T> provider(T value) {
        ObjectProvider<T> out = mock(ObjectProvider.class);
        when(out.getIfAvailable()).thenReturn(value);
        return out;
    }

    /** Index of the pair between the groups named {@code a} and {@code b} in a merge prompt, or -1. */
    private static int pairIndex(String prompt, String a, String b) {
        String codeA = null, codeB = null;
        for (String line : prompt.split("\n")) {
            if (line.matches("G\\d+ \".*")) {
                String code = line.substring(0, line.indexOf(' '));
                if (line.contains(a + " (")) codeA = code;
                if (line.contains(b + " (")) codeB = code;
            }
        }
        if (codeA == null || codeB == null) return -1;
        for (String line : prompt.split("\n")) {
            var m = java.util.regex.Pattern.compile("^(\\d+)\\. (G\\d+) ↔ (G\\d+)$").matcher(line);
            if (m.matches() && java.util.Set.of(m.group(2), m.group(3)).equals(java.util.Set.of(codeA, codeB)))
                return Integer.parseInt(m.group(1));
        }
        return -1;
    }

    static final class ScriptedAi implements TopicGroupingAi {
        final List<String> assignPrompts = new ArrayList<>();
        final List<String> mergePrompts = new ArrayList<>();
        Function<String, List<Assignment>> assign = prompt -> List.of();
        Function<String, List<Merge>> merge = prompt -> List.of();
        boolean fail, failMerge;

        @Override public Result<Assignment> assign(String prompt) {
            assignPrompts.add(prompt);
            return fail ? Result.failed("test", "m", "v") : new Result<>(true, assign.apply(prompt), "test", "m", "v", 1, 1, BigDecimal.ZERO);
        }

        @Override public Result<Merge> merge(String prompt) {
            mergePrompts.add(prompt);
            return failMerge ? Result.failed("test", "m", "v") : new Result<>(true, merge.apply(prompt), "test", "m", "v", 1, 1, BigDecimal.ZERO);
        }

        @Override public Result<Faded> faded(String prompt) {
            return Result.failed("test", "m", "v");
        }
    }

    /** Bag of words: texts sharing words are similar. */
    static final class WordEmbedder implements TopicEmbedder {
        @Override public List<float[]> embed(List<String> texts) {
            List<float[]> out = new ArrayList<>();
            for (String text : texts) {
                float[] v = new float[DIMENSIONS];
                for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
                    if (word.isEmpty()) continue;
                    CRC32 crc = new CRC32();
                    crc.update(word.getBytes(StandardCharsets.UTF_8));
                    v[(int) (crc.getValue() % DIMENSIONS)] += 1f;
                }
                out.add(v);
            }
            return out;
        }
    }

    /** Same semantics as JpaTopicGroupStore, in memory. */
    static final class MemoryStore implements TopicGroupStore {
        final List<Group> groups = new ArrayList<>();
        final List<Member> members = new ArrayList<>();
        final List<String> events = new ArrayList<>();
        private long sequence;

        void topic(String subject, String quote, LocalDate date) {
            members.add(new Member(new UUID(0, ++sequence), UUID.randomUUID(), date, subject, quote, null, null));
        }

        List<String> names() {
            return groups.stream().filter(g -> "ACTIVE".equals(g.status())).map(Group::name).toList();
        }

        @Override public State load(UUID userId) { return new State(List.copyOf(groups), List.copyOf(members)); }

        @Override public void apply(UUID userId, Changes changes, Instant now) {
            changes.newGroups().forEach(g -> groups.add(new Group(g.id(), g.name(), "ACTIVE", null)));
            for (var a : changes.assignments()) replace(a.signalId(), m -> m.groupId() == null
                    ? new Member(m.signalId(), m.entryId(), m.date(), m.subject(), m.quote(), a.groupId(), m.contextEmbedding()) : m);
            for (var e : changes.embeddings()) replace(e.signalId(),
                    m -> new Member(m.signalId(), m.entryId(), m.date(), m.subject(), m.quote(), m.groupId(), e.vector()));
            for (var merge : changes.merges()) {
                groups.replaceAll(g -> g.id().equals(merge.sourceId()) ? new Group(g.id(), g.name(), "MERGED", merge.targetId()) : g);
                members.replaceAll(m -> merge.sourceId().equals(m.groupId())
                        ? new Member(m.signalId(), m.entryId(), m.date(), m.subject(), m.quote(), merge.targetId(), m.contextEmbedding()) : m);
                events.add("MERGE:" + changes.effectiveOn());
            }
            for (var r : changes.renames()) {
                groups.replaceAll(g -> g.id().equals(r.groupId()) ? new Group(g.id(), r.newName(), g.status(), g.mergedIntoId()) : g);
                events.add("RENAME:" + changes.effectiveOn());
            }
        }

        private void replace(UUID id, Function<Member, Member> change) {
            members.replaceAll(m -> m.signalId().equals(id) ? change.apply(m) : m);
        }

        @Override public void recordUsage(UUID userId, String operation, TopicGroupingAi.Result<?> result, long latencyMs, Instant now) {}
    }
}
