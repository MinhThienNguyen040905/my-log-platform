package com.mylog.analysis.application;

import com.mylog.platform.id.IdGenerator;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * B2 of the reflection journey (spec/15 §3, §4, §7.1; port of {@code pattern-lab/lab/topics.py TopicStore}).
 * Ungrouped topics are processed in 7-day steps, oldest first, ending at {@code today}:
 * <ol>
 *   <li>a subject seen before goes to its group without a provider call;</li>
 *   <li>bge-m3 shortlists up to 5 groups by mean similarity to their members (floor 0.62); a topic with no
 *       candidate and no similar new topic that week starts a group named after itself;</li>
 *   <li>the rest go to the provider in one call per step, each topic choosing among its own candidates or
 *       {@code new:<name>};</li>
 *   <li>then groups with entries in the last 28 days are compared with their 3 nearest groups (embedding of
 *       "subject: quote", no floor) and the provider says which pairs are one story; groups are only merged into
 *       the oldest, never split, and the merged story may get a new validated, unique name.</li>
 * </ol>
 * Without an embedder every topic is asked against the 30 groups with the most recent entries and no merge runs.
 * A failed assignment call stores nothing for that step (it is retried on the next run); a failed merge call only
 * skips merging. The provider sees subjects, short quotes, local group codes and day numbers relative to the
 * oldest date in the prompt; never IDs, email or dates. Journey consent is checked before every provider call.
 * Not transactional: provider calls happen between reads and the per-step write.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class TopicGroupingService {
    static final double FLOOR = 0.62;
    static final int SHORTLIST = 5;
    static final int EXAMPLES = 4;
    static final int STEP_DAYS = 7;
    static final int MERGE_ACTIVE_DAYS = 28;
    static final int MERGE_SHORTLIST = 3;
    static final int NO_EMBEDDING_CANDIDATES = 30;
    static final int QUOTE_CONTEXT = 100;
    static final String GROUP_PROMPT_VERSION = "jr-group-v2";
    static final String MERGE_PROMPT_VERSION = "jr-merge-v3";

    // Copied from pattern-lab/lab/topics.py (SYSTEM, MERGE_SYSTEM); keep them in step.
    public static final String GROUP_INSTRUCTIONS = """
            Bạn gom chủ đề nhật ký của MỘT người theo MẠCH CHUYỆN, để sau này đếm xem chuyện gì lặp lại.
            Bạn nhận các nhóm ứng viên (mã, tên, vài chủ đề mẫu kèm ngày) và các chủ đề mới (số thứ tự, chủ đề, ngày, ứng viên).
            Với mỗi chủ đề mới: chọn MỘT mã trong ứng viên CỦA NÓ nếu là cùng một chuyện, hoặc "new:<tên ngắn>".
            - Cùng chuyện: cùng một việc lặp lại dù chữ khác (vd "tập gym" ↔ "tập tạ ở phòng gym"; "trễ deadline", "chạy deadline
              tới khuya", "hạn nộp kế hoạch" ↔ "deadline công việc"), hoặc các bước của cùng một sự kiện, ngày gần nhau (vd "đặt vé
              đi Đà Lạt", "xếp vali" ↔ "chuyến đi Đà Lạt"), hoặc cùng MỘT người cụ thể trong cùng một kiểu tình huống lặp lại (vd
              "mẹ chồng chê món ăn", "mẹ chồng góp ý chuyện nuôi con", "bị so sánh ở nhà nội" ↔ "chuyện với mẹ chồng").
            - Khác chuyện: chỉ giống chung chung: cùng là việc nhà, cùng giải trí, cùng ở chỗ làm nhưng khác việc, cùng một cảm xúc
              (vd "nấu ăn" khác "đi chợ"; "ăn trưa với đồng nghiệp" khác "làm thêm giờ"); cùng một người nhưng việc khác hẳn
              (vd "đi ăn sinh nhật mẹ" khác "cãi nhau với mẹ").
            - Tên nhóm mới: 2–5 chữ, chữ thường, là sự việc/hoạt động/người/nơi chốn, KHÔNG phải cảm xúc. Nhiều chủ đề mới có thể
              chung một nhóm mới (dùng đúng cùng tên).
            Trả JSON {"assign":[{"index":số thứ tự,"group":"<mã ứng viên>" hoặc "new:<tên>"}]} cho MỌI chủ đề mới.""";

    public static final String MERGE_INSTRUCTIONS = """
            Bạn xem các nhóm chủ đề trong nhật ký của MỘT người. Mỗi nhóm có mã, tên, số lần và vài chủ đề mẫu kèm ngày và câu trong bài «…».
            Với từng CẶP được hỏi, cho biết hai nhóm có phải CÙNG MỘT MẠCH CHUYỆN không, để gộp lại khi đếm chuyện gì lặp lại.
            - Cùng chuyện: cùng một việc lặp lại dù chữ khác (vd "trễ deadline" ↔ "chạy deadline tới khuya"); các bước của cùng một
              sự kiện (vd "đặt vé đi Đà Lạt" ↔ "xếp vali"); cùng MỘT người cụ thể trong cùng một kiểu tình huống lặp lại
              (vd "mẹ chồng chê món ăn" ↔ "mẹ chồng góp ý nuôi con" ↔ "bị so sánh ở nhà nội").
            - Khác chuyện: chỉ giống chung chung: cùng việc nhà, cùng giải trí, cùng ở chỗ làm nhưng khác việc, cùng cảm xúc
              (vd "nấu ăn" khác "đi chợ"; "ăn trưa với đồng nghiệp" khác "làm thêm giờ"); cùng người nhưng việc khác hẳn
              (vd "đi ăn sinh nhật mẹ" khác "cãi nhau với mẹ").
            Chỉ chọn cặp khi chắc chắn. Với mỗi cặp chọn, đặt tên cho CẢ CHUYỆN sau khi gộp: 2–5 chữ, chữ thường, là sự việc/người/
            hoạt động (vd "chuyện với mẹ chồng", "deadline công việc"), KHÔNG phải cảm xúc.
            Trả JSON {"merge":[{"pair":số thứ tự cặp,"name":"<tên cả chuyện>"}]} (có thể rỗng).""";

    /** {@code status}: OK, NOTHING_TO_DO, CONSENT_REQUIRED, AI_UNAVAILABLE or FAILED. Counts only, never text. */
    public record Summary(String status, int assigned, int newGroups, int merges, int renames, int providerCalls) {
        static Summary of(String status) { return new Summary(status, 0, 0, 0, 0, 0); }
    }

    private final TopicGroupStore store;
    private final ObjectProvider<TopicGroupingAi> ai;
    private final ObjectProvider<TopicEmbedder> embedder;
    private final UserProfileUseCase users;
    private final IdGenerator ids;
    private final Clock clock;

    public TopicGroupingService(TopicGroupStore store, ObjectProvider<TopicGroupingAi> ai,
                                ObjectProvider<TopicEmbedder> embedder, UserProfileUseCase users, IdGenerator ids,
                                Clock clock) {
        this.store = store; this.ai = ai; this.embedder = embedder; this.users = users; this.ids = ids; this.clock = clock;
    }

    /** Groups every ungrouped topic dated up to {@code today} (the user's local date). */
    public Summary run(UUID userId, LocalDate today) {
        TopicGroupingAi provider = ai.getIfAvailable();
        if (provider == null) return Summary.of("AI_UNAVAILABLE");
        if (!consented(userId)) return Summary.of("CONSENT_REQUIRED");
        TopicEmbedder vectors = embedder.getIfAvailable();
        int assigned = 0, created = 0, merges = 0, renames = 0, calls = 0;
        boolean any = false;
        Set<UUID> processed = new HashSet<>();
        while (true) {
            TopicGroupStore.State state = store.load(userId);
            List<TopicGroupStore.Member> step = nextStep(state, today);
            if (step.isEmpty()) break;
            // A topic that is still ungrouped after its step was stored would loop forever: stop instead.
            if (step.stream().anyMatch(m -> !processed.add(m.signalId())))
                return new Summary("FAILED", assigned, created, merges, renames, calls);
            any = true;
            Step work = new Step(userId, state, step, provider, vectors);
            String status = work.run();
            calls += work.calls;
            if (!"OK".equals(status)) return new Summary(status, assigned, created, merges, renames, calls);
            store.apply(userId, work.changes(), clock.instant());
            assigned += work.assignments.size();
            created += work.newGroups.size();
            merges += work.merges.size();
            renames += work.renames.size();
        }
        return any ? new Summary("OK", assigned, created, merges, renames, calls) : Summary.of("NOTHING_TO_DO");
    }

    /** Ungrouped topics of the oldest 7-day step ending at {@code today} (steps: today-6..today, today-13..today-7…). */
    static List<TopicGroupStore.Member> nextStep(TopicGroupStore.State state, LocalDate today) {
        TreeMap<Long, List<TopicGroupStore.Member>> steps = new TreeMap<>(Comparator.reverseOrder());
        for (var member : state.members())
            if (member.groupId() == null && !member.date().isAfter(today))
                steps.computeIfAbsent(ChronoUnit.DAYS.between(member.date(), today) / STEP_DAYS, k -> new ArrayList<>())
                        .add(member);
        if (steps.isEmpty()) return List.of();
        List<TopicGroupStore.Member> oldest = new ArrayList<>(steps.firstEntry().getValue());
        oldest.sort(Comparator.comparing(TopicGroupStore.Member::date).thenComparing(TopicGroupStore.Member::signalId));
        return oldest;
    }

    private boolean consented(UUID userId) {
        return users.isConsentGranted(userId, "AI_PROCESSING")
                && JourneyConsent.scope(users.consents(userId)) == JourneyConsent.Scope.JOURNEY;
    }

    /** One 7-day step over an in-memory copy of the user's groups. */
    private final class Step {
        private final UUID userId;
        private final List<TopicGroupStore.Member> items;
        private final TopicGroupingAi provider;
        private final TopicEmbedder vectors;
        private final LocalDate weekEnd;
        /** Every group (ACTIVE and MERGED) in creation order; new groups are appended. */
        private final List<UUID> order = new ArrayList<>();
        private final Map<UUID, String> names = new HashMap<>();
        private final Map<UUID, UUID> mergedInto = new HashMap<>();
        /** Members of ACTIVE groups, oldest first. */
        private final Map<UUID, List<TopicGroupStore.Member>> members = new LinkedHashMap<>();
        private final Map<String, UUID> subjectGroup = new HashMap<>();
        private final Map<UUID, float[]> storedContext = new HashMap<>();

        final List<TopicGroupStore.NewGroup> newGroups = new ArrayList<>();
        final List<TopicGroupStore.Assign> assignments = new ArrayList<>();
        final List<TopicGroupStore.Embedding> embeddings = new ArrayList<>();
        final List<TopicGroupStore.MergeGroups> merges = new ArrayList<>();
        final List<TopicGroupStore.Rename> renames = new ArrayList<>();
        int calls;

        Step(UUID userId, TopicGroupStore.State state, List<TopicGroupStore.Member> items, TopicGroupingAi provider,
             TopicEmbedder vectors) {
            this.userId = userId; this.items = items; this.provider = provider; this.vectors = vectors;
            this.weekEnd = items.stream().map(TopicGroupStore.Member::date).max(LocalDate::compareTo).orElseThrow();
            for (var group : state.groups()) {
                order.add(group.id());
                names.put(group.id(), group.name());
                if (group.mergedIntoId() != null) mergedInto.put(group.id(), group.mergedIntoId());
                else members.put(group.id(), new ArrayList<>());
            }
            List<TopicGroupStore.Member> assigned = state.members().stream().filter(m -> m.groupId() != null)
                    .sorted(Comparator.comparing(TopicGroupStore.Member::date).thenComparing(TopicGroupStore.Member::signalId))
                    .toList();
            for (var member : assigned) {
                members.computeIfAbsent(member.groupId(), k -> new ArrayList<>()).add(member);
                subjectGroup.putIfAbsent(member.subject(), member.groupId());
                if (member.contextEmbedding() != null) storedContext.put(member.signalId(), member.contextEmbedding());
            }
        }

        TopicGroupStore.Changes changes() {
            return new TopicGroupStore.Changes(weekEnd, newGroups, assignments, embeddings, merges, renames);
        }

        String run() {
            List<TopicGroupStore.Member> pending = new ArrayList<>();
            for (var item : items) {
                UUID group = subjectGroup.get(item.subject());
                if (group != null) put(group, item);
                else pending.add(item);
            }
            if (!pending.isEmpty() && !assign(pending)) return "FAILED";
            if (vectors != null) mergeWeek();
            return "OK";
        }

        /** Returns false when the provider call failed (nothing of this step is stored). */
        private boolean assign(List<TopicGroupStore.Member> pending) {
            List<TopicGroupStore.Member> asks = new ArrayList<>();
            List<List<UUID>> candidates = new ArrayList<>();
            Map<String, float[]> subjectVectors = vectors == null ? null : embedSubjects(pending);
            if (subjectVectors == null) {
                // No embedding: every topic is asked against the groups with the most recent entries.
                List<UUID> recent = members.entrySet().stream().filter(e -> !e.getValue().isEmpty())
                        .sorted(Comparator.comparing((Map.Entry<UUID, List<TopicGroupStore.Member>> e) ->
                                e.getValue().getLast().date()).reversed())
                        .limit(NO_EMBEDDING_CANDIDATES).map(Map.Entry::getKey).toList();
                for (var item : pending) { asks.add(item); candidates.add(recent); }
            } else {
                Map<UUID, float[]> sums = new HashMap<>();
                members.forEach((group, list) -> {
                    if (!list.isEmpty()) sums.put(group, sum(list.stream().map(m -> subjectVectors.get(m.subject())).toList()));
                });
                for (var item : pending) {
                    float[] v = subjectVectors.get(item.subject());
                    List<UUID> candidate = sums.entrySet().stream()
                            .map(e -> Map.entry(e.getKey(), dot(e.getValue(), v) / members.get(e.getKey()).size()))
                            .sorted(Map.Entry.<UUID, Double>comparingByValue().reversed())
                            .limit(SHORTLIST).filter(e -> e.getValue() >= FLOOR).map(Map.Entry::getKey).toList();
                    boolean sibling = pending.stream().anyMatch(o -> !o.subject().equals(item.subject())
                            && dot(subjectVectors.get(o.subject()), v) >= FLOOR);
                    if (!candidate.isEmpty() || sibling) { asks.add(item); candidates.add(candidate); }
                    else if (subjectGroup.containsKey(item.subject())) put(subjectGroup.get(item.subject()), item);
                    else put(newGroup(item.subject()), item);
                }
            }
            if (asks.isEmpty()) return true;
            if (!consented(userId)) return false;
            Map<Integer, String> answer = askAssignments(asks, candidates);
            if (answer == null) return false;
            Map<String, UUID> byName = new HashMap<>();
            for (UUID group : order) byName.put(names.get(group), group);
            for (int i = 0; i < asks.size(); i++) {
                var item = asks.get(i);
                Map<String, UUID> codes = codes();
                String choice = answer.getOrDefault(i, "");
                UUID chosen = codes.get(choice);
                if (chosen != null && candidates.get(i).contains(chosen)) { put(chosen, item); continue; }
                String name = choice.startsWith("new:") ? choice.substring(4).strip().toLowerCase(java.util.Locale.ROOT) : "";
                if (!TopicValidator.isValidGroupName(name)) name = item.subject();
                UUID group = byName.get(name);
                if (group == null) { group = newGroup(name); byName.put(names.get(group), group); }
                put(resolve(group), item);
            }
            return true;
        }

        private Map<Integer, String> askAssignments(List<TopicGroupStore.Member> asks, List<List<UUID>> candidates) {
            Map<String, UUID> codes = codes();
            Map<UUID, String> codeOf = invert(codes);
            List<UUID> known = order.stream().filter(g -> candidates.stream().anyMatch(c -> c.contains(g))).toList();
            Days days = new Days();
            known.forEach(g -> examples(g).forEach(m -> days.see(m.date())));
            asks.forEach(m -> days.see(m.date()));
            String listing = known.stream().map(g -> describe(g, codeOf, days, false)).collect(Collectors.joining("\n"));
            StringBuilder lines = new StringBuilder();
            for (int i = 0; i < asks.size(); i++) {
                var cands = candidates.get(i).stream().map(codeOf::get).collect(Collectors.joining(", "));
                lines.append(i).append(". ").append(asks.get(i).subject()).append(" — ngày ").append(days.of(asks.get(i).date()))
                        .append(" — ứng viên: ").append(cands.isEmpty() ? "không có (chỉ được tạo nhóm mới)" : cands);
                if (i < asks.size() - 1) lines.append('\n');
            }
            String prompt = "Nhóm ứng viên:\n" + (listing.isEmpty() ? "(chưa có)" : listing) + "\n\nChủ đề mới:\n" + lines;
            var result = timed("TOPIC_GROUPING", () -> provider.assign(prompt));
            if (!result.succeeded()) return null;
            Map<Integer, String> out = new HashMap<>();
            for (var a : result.items()) if (a != null && a.group() != null) out.putIfAbsent(a.index(), a.group());
            return out;
        }

        private void mergeWeek() {
            LocalDate since = weekEnd.minusDays(MERGE_ACTIVE_DAYS - 1L);
            List<UUID> live = order.stream().filter(g -> !members.getOrDefault(g, List.of()).isEmpty()).toList();
            if (live.size() < 2) return;
            Map<UUID, float[]> context = contextVectors(live);
            if (context == null) return;
            Map<UUID, float[]> sums = new HashMap<>();
            for (UUID g : live) sums.put(g, sum(members.get(g).stream().map(m -> context.get(m.signalId())).toList()));
            Set<List<UUID>> pairSet = new LinkedHashSet<>();
            for (UUID a : live) {
                if (members.get(a).stream().noneMatch(m -> !m.date().isBefore(since))) continue;
                live.stream().filter(b -> !b.equals(a))
                        .map(b -> Map.entry(b, dot(sums.get(a), sums.get(b)) / ((double) members.get(a).size() * members.get(b).size())))
                        .sorted(Map.Entry.<UUID, Double>comparingByValue().reversed()).limit(MERGE_SHORTLIST)
                        .forEach(e -> pairSet.add(sortByAge(a, e.getKey())));
            }
            if (pairSet.isEmpty()) return;
            List<List<UUID>> pairs = new ArrayList<>(pairSet);
            pairs.sort(Comparator.comparing((List<UUID> p) -> order.indexOf(p.get(0))).thenComparing(p -> order.indexOf(p.get(1))));
            List<UUID> shown = order.stream().filter(g -> pairs.stream().anyMatch(p -> p.contains(g))).toList();
            if (!consented(userId)) return;
            Map<UUID, String> codeOf = invert(codes());
            Days days = new Days();
            shown.forEach(g -> examples(g).forEach(m -> days.see(m.date())));
            StringBuilder prompt = new StringBuilder("Nhóm:\n");
            prompt.append(shown.stream().map(g -> describe(g, codeOf, days, true)).collect(Collectors.joining("\n")));
            prompt.append("\n\nCặp cần xét:\n");
            for (int i = 0; i < pairs.size(); i++) {
                prompt.append(i).append(". ").append(codeOf.get(pairs.get(i).get(0))).append(" ↔ ").append(codeOf.get(pairs.get(i).get(1)));
                if (i < pairs.size() - 1) prompt.append('\n');
            }
            var result = timed("TOPIC_MERGE", () -> provider.merge(prompt.toString()));
            if (!result.succeeded()) return;
            Map<Integer, String> chosen = new TreeMap<>();
            for (var m : result.items())
                if (m != null && m.pair() >= 0 && m.pair() < pairs.size())
                    chosen.putIfAbsent(m.pair(), m.name() == null ? "" : m.name().strip().toLowerCase(java.util.Locale.ROOT));
            Map<UUID, UUID> parent = new HashMap<>();
            shown.forEach(g -> parent.put(g, g));
            for (int i : chosen.keySet()) {
                UUID a = root(parent, pairs.get(i).get(0)), b = root(parent, pairs.get(i).get(1));
                if (a.equals(b)) continue;
                List<UUID> sorted = sortByAge(a, b);
                parent.put(sorted.get(1), sorted.get(0));
            }
            Map<UUID, String> storyName = new LinkedHashMap<>();
            for (int i : chosen.keySet()) {
                UUID r = root(parent, pairs.get(i).get(0));
                if (!storyName.containsKey(r) && TopicValidator.isValidGroupName(chosen.get(i))) storyName.put(r, chosen.get(i));
            }
            for (UUID g : shown) {
                UUID target = root(parent, g);
                if (target.equals(g) || members.getOrDefault(g, List.of()).isEmpty()) continue;
                members.get(target).addAll(members.remove(g));
                members.get(target).sort(Comparator.comparing(TopicGroupStore.Member::date).thenComparing(TopicGroupStore.Member::signalId));
                mergedInto.put(g, target);
                subjectGroup.replaceAll((subject, group) -> group.equals(g) ? target : group);
                merges.add(new TopicGroupStore.MergeGroups(g, target));
            }
            storyName.forEach((target, name) -> {
                boolean taken = names.entrySet().stream().anyMatch(e -> !e.getKey().equals(target) && e.getValue().equals(name));
                if (!name.equals(names.get(target)) && !taken) {
                    renames.add(new TopicGroupStore.Rename(target, names.get(target), name));
                    names.put(target, name);
                }
            });
        }

        /** "subject: quote[:100]" vectors for every member of the live groups; new ones are embedded and kept. */
        private Map<UUID, float[]> contextVectors(List<UUID> live) {
            Map<UUID, float[]> out = new HashMap<>();
            List<TopicGroupStore.Member> missing = new ArrayList<>();
            for (UUID g : live)
                for (var m : members.get(g)) {
                    float[] stored = storedContext.get(m.signalId());
                    if (stored != null) out.put(m.signalId(), normalized(stored));
                    else missing.add(m);
                }
            if (!missing.isEmpty()) {
                List<String> texts = missing.stream().map(TopicGroupingService::contextText).toList();
                List<String> distinct = new ArrayList<>(new LinkedHashSet<>(texts));
                List<float[]> vectorsOut = vectors.embed(distinct);
                if (!valid(vectorsOut, distinct.size())) return null;
                Map<String, float[]> byText = new HashMap<>();
                for (int i = 0; i < distinct.size(); i++) byText.put(distinct.get(i), vectorsOut.get(i));
                for (int i = 0; i < missing.size(); i++) {
                    float[] v = byText.get(texts.get(i));
                    embeddings.add(new TopicGroupStore.Embedding(missing.get(i).signalId(), v));
                    storedContext.put(missing.get(i).signalId(), v);
                    out.put(missing.get(i).signalId(), normalized(v));
                }
            }
            return out;
        }

        /** Subject vectors of every member subject and the pending subjects; null when embedding failed. */
        private Map<String, float[]> embedSubjects(List<TopicGroupStore.Member> pending) {
            Set<String> subjects = new LinkedHashSet<>();
            members.values().forEach(list -> list.forEach(m -> subjects.add(m.subject())));
            pending.forEach(m -> subjects.add(m.subject()));
            List<String> texts = new ArrayList<>(subjects);
            List<float[]> out = vectors.embed(texts);
            if (!valid(out, texts.size())) return null;
            Map<String, float[]> map = new HashMap<>();
            for (int i = 0; i < texts.size(); i++) map.put(texts.get(i), normalized(out.get(i)));
            return map;
        }

        private void put(UUID group, TopicGroupStore.Member item) {
            UUID target = resolve(group);
            members.computeIfAbsent(target, k -> new ArrayList<>()).add(item);
            subjectGroup.putIfAbsent(item.subject(), target);
            assignments.add(new TopicGroupStore.Assign(item.signalId(), target));
        }

        private UUID newGroup(String name) {
            String unique = name;
            for (int n = 2; names.containsValue(unique); n++) unique = name + " (" + n + ")";
            UUID id = ids.next();
            order.add(id);
            names.put(id, unique);
            members.put(id, new ArrayList<>());
            newGroups.add(new TopicGroupStore.NewGroup(id, unique));
            return id;
        }

        private UUID resolve(UUID group) {
            UUID out = group;
            Set<UUID> seen = new HashSet<>();
            while (mergedInto.containsKey(out) && seen.add(out)) out = mergedInto.get(out);
            return out;
        }

        private List<UUID> sortByAge(UUID a, UUID b) {
            return order.indexOf(a) <= order.indexOf(b) ? List.of(a, b) : List.of(b, a);
        }

        /** Local prompt codes G0, G1… by creation order; never database IDs. */
        private Map<String, UUID> codes() {
            Map<String, UUID> out = new HashMap<>();
            for (int i = 0; i < order.size(); i++) out.put("G" + i, order.get(i));
            return out;
        }

        /** Up to 4 newest members with distinct subjects. */
        private List<TopicGroupStore.Member> examples(UUID group) {
            List<TopicGroupStore.Member> list = members.getOrDefault(group, List.of());
            List<TopicGroupStore.Member> out = new ArrayList<>();
            Set<String> seen = new HashSet<>();
            for (int i = list.size() - 1; i >= 0 && out.size() < EXAMPLES; i--)
                if (seen.add(list.get(i).subject())) out.add(list.get(i));
            return out;
        }

        private String describe(UUID group, Map<UUID, String> codeOf, Days days, boolean quotes) {
            String shown = examples(group).stream().map(m -> m.subject() + " ngày " + days.of(m.date())
                    + (quotes && m.quote() != null ? " «" + head(m.quote(), QUOTE_CONTEXT) + "»" : ""))
                    .collect(Collectors.joining("; "));
            return codeOf.get(group) + " \"" + names.get(group) + "\" (" + members.get(group).size() + " lần; mẫu: " + shown + ")";
        }

        private <T> TopicGroupingAi.Result<T> timed(String operation, Supplier<TopicGroupingAi.Result<T>> call) {
            long started = System.nanoTime();
            var result = call.get();
            calls++;
            store.recordUsage(userId, operation, result, Duration.ofNanos(System.nanoTime() - started).toMillis(), clock.instant());
            return result;
        }
    }

    /** Day numbers relative to the oldest date shown in one prompt (spec/15 §6: no dates to the provider). */
    private static final class Days {
        private LocalDate base;
        void see(LocalDate date) { if (base == null || date.isBefore(base)) base = date; }
        long of(LocalDate date) { return base == null ? 0 : ChronoUnit.DAYS.between(base, date); }
    }

    static String contextText(TopicGroupStore.Member member) {
        return member.quote() == null ? member.subject() : member.subject() + ": " + head(member.quote(), QUOTE_CONTEXT);
    }

    private static String head(String text, int length) {
        return text.length() <= length ? text : text.substring(0, length);
    }

    private static UUID root(Map<UUID, UUID> parent, UUID group) {
        UUID out = group;
        while (!parent.get(out).equals(out)) out = parent.get(out);
        return out;
    }

    private static Map<UUID, String> invert(Map<String, UUID> codes) {
        Map<UUID, String> out = new HashMap<>();
        codes.forEach((code, id) -> out.put(id, code));
        return out;
    }

    private static boolean valid(List<float[]> vectors, int expected) {
        return vectors != null && vectors.size() == expected
                && vectors.stream().allMatch(v -> v != null && v.length == TopicEmbedder.DIMENSIONS);
    }

    static float[] normalized(float[] v) {
        double norm = 0;
        for (float x : v) norm += (double) x * x;
        norm = Math.sqrt(norm);
        float[] out = new float[v.length];
        if (norm == 0) return out;
        for (int i = 0; i < v.length; i++) out[i] = (float) (v[i] / norm);
        return out;
    }

    private static float[] sum(List<float[]> vectors) {
        float[] out = new float[vectors.getFirst().length];
        for (float[] v : vectors) for (int i = 0; i < out.length; i++) out[i] += v[i];
        return out;
    }

    private static double dot(float[] a, float[] b) {
        double out = 0;
        for (int i = 0; i < a.length; i++) out += (double) a[i] * b[i];
        return out;
    }
}
