package com.mylog.insight.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Journey cards of one night (spec/15 §4, B3): EMOTION_LINK (a topic group whose mentions lean clearly towards
 * one mood, compared with the user's other topics), thinking-pattern cards ({@link ThinkingPatternRules}) and
 * FADED (a positive, regular topic that went quiet). Java port of {@code pattern-lab/lab/cards.py}: thresholds
 * are the ones fixed before the hard eval and must not be tuned on results. Mood is the valence of the topic in
 * that entry, never the mood of the whole entry. Pure functions; no Spring, no persistence, no provider.
 */
public final class JourneyCardRules {
    public static final int WINDOW_DAYS = 30;
    public static final int FADED_HISTORY_DAYS = 90;
    public static final int EL_MIN_ENTRIES = 4;
    public static final int EL_MIN_SPAN_DAYS = 21;
    public static final double EL_MIN_RATE = 0.60;
    public static final double EL_MIN_LIFT = 0.30;
    public static final double ALPHA = 0.01;
    public static final double THOUGHT_SHARE = 0.50;
    public static final int THOUGHT_MIN = 3;
    public static final int FADED_MIN_ENTRIES = 4;
    public static final int FADED_MIN_SPAN_DAYS = 28;
    public static final int FADED_MAX_GAP_DAYS = 21;
    public static final int FADED_SILENCE_DAYS = 21;
    public static final int FADED_MIN_WRITTEN = 6;
    public static final double FADED_POSITIVE_SHARE = 0.60;
    public static final int MAX_LIVE = 3;
    public static final int NEW_EVERY_DAYS = 7;
    public static final double OVERLAP = 0.50;
    public static final int KEEP_MIN_HITS = 2;
    public static final double KEEP_MIN_RATE = 0.50;
    public static final int COOLDOWN_DAYS = 30;
    public static final int NOT_REALLY_QUIET_DAYS = 60;
    public static final int MAX_QUOTES = 2;

    /** Card kinds as stored in {@code pattern_recognitions.card_type}; the priority order is spec/15 §4. */
    public enum Type {
        EL_NEG_THOUGHT(0), EL_NEG(1), TP(2), FADED(3), EL_POS(4);

        final int priority;

        Type(int priority) { this.priority = priority; }

        public String cardType() {
            return switch (this) {
                case TP -> "THINKING";
                case FADED -> "FADED";
                default -> "EMOTION_LINK";
            };
        }

        public String direction() {
            return switch (this) {
                case EL_NEG, EL_NEG_THOUGHT -> "NEG";
                case EL_POS -> "POS";
                default -> null;
            };
        }

        public boolean topical() { return this != TP; }

        public static Type of(String cardType, String direction, String code) {
            return switch (cardType) {
                case "THINKING" -> TP;
                case "FADED" -> FADED;
                case "EMOTION_LINK" -> "POS".equals(direction) ? EL_POS : code == null ? EL_NEG : EL_NEG_THOUGHT;
                default -> throw new IllegalArgumentException("Unknown card type");
            };
        }
    }

    /** A saved, readable entry that the journey reader has read at its current content version. */
    public record Entry(UUID id, LocalDate date, int contentVersion) {}

    /** One topic of one entry; {@code groupId} is the group after merges, null while it waits for grouping. */
    public record Topic(UUID signalId, UUID entryId, LocalDate date, UUID groupId, int valence, int position,
                        boolean hasQuote) {}

    /** A thinking-pattern signal of the journey reading of an entry. */
    public record Thought(UUID signalId, UUID entryId, LocalDate date, String code, BigDecimal confidence) {}

    public record Input(LocalDate night, List<Entry> entries, List<Topic> topics, List<Thought> thoughts) {
        public Input {
            entries = List.copyOf(entries); topics = List.copyOf(topics); thoughts = List.copyOf(thoughts);
        }
    }

    /** A card candidate or the refreshed numbers of a live card. */
    public record Candidate(Type type, UUID groupId, String code, Set<UUID> evidenceEntries, List<UUID> topicSignals,
                            List<UUID> thoughtSignals, List<UUID> quoteTopicSignals, List<UUID> quoteThoughtSignals,
                            int total, int hits, BigDecimal baseRate, BigDecimal averageConfidence, int weekCount,
                            Integer silenceDays, LocalDate periodStart) {
        public String key() { return key(groupId, code, type); }

        static String key(UUID groupId, String code, Type type) {
            return type.topical() ? "G:" + groupId : "C:" + code;
        }
    }

    /** A FADED group that passed the statistics; the provider still has to say "routine, not mentioned since". */
    public record FadedProbe(UUID groupId, LocalDate lastMention, int silenceDays, List<Topic> mentions,
                             List<Entry> laterEntries) {}

    public record FadedVerdict(String kind, boolean stillMentioned) {
        public boolean faded() { return "ROUTINE".equals(kind) && !stillMentioned; }
    }

    /**
     * A stored card of any status. {@code groupId} is already followed through merges; {@code storedGroupId} is
     * what the row points at. {@code evidenceEntries} is only needed for live cards.
     */
    public record Card(UUID id, Type type, String code, UUID groupId, UUID storedGroupId, String status,
                       String feedback, LocalDate feedbackOn, boolean hasPlan, LocalDate createdOn,
                       LocalDate supersededOn, Set<UUID> evidenceEntries) {
        public String key() { return Candidate.key(groupId, code, type); }

        boolean live() { return "ACTIVE".equals(status); }
    }

    public record Supersede(UUID cardId, String reason) {}

    public record Retarget(UUID cardId, UUID groupId) {}

    /** Refresh a live card; {@code candidate.code} may differ from the stored code (thinking pattern added/removed). */
    public record Update(UUID cardId, Candidate candidate) {}

    /** A FADED card that stays live: only its silence grows. */
    public record Silence(UUID cardId, int silenceDays) {}

    public record Plan(List<Supersede> supersedes, List<Retarget> retargets, List<Update> updates,
                       List<Silence> silences, Optional<Candidate> create) {}

    public record Progress(String verdict, int beforeHits, int beforeTotal, int afterHits, int afterTotal,
                           BigDecimal pValue, boolean done) {}

    private JourneyCardRules() {}

    // ------------------------------------------------------------------ mentions

    /** (group → entry → the topic of that group with the largest |valence|; the first one on ties). */
    static Map<UUID, Map<UUID, Topic>> mentions(Collection<Topic> topics, LocalDate from, LocalDate to) {
        List<Topic> sorted = new ArrayList<>(topics);
        sorted.sort(Comparator.comparing(Topic::date).thenComparing(Topic::entryId).thenComparingInt(Topic::position));
        Map<UUID, Map<UUID, Topic>> out = new LinkedHashMap<>();
        for (Topic t : sorted) {
            if (t.groupId() == null || t.date().isBefore(from) || t.date().isAfter(to)) continue;
            out.computeIfAbsent(t.groupId(), k -> new LinkedHashMap<>())
                    .merge(t.entryId(), t, (a, b) -> Math.abs(b.valence()) > Math.abs(a.valence()) ? b : a);
        }
        return out;
    }

    private static LocalDate windowStart(LocalDate night) {
        return night.minusDays(WINDOW_DAYS - 1L);
    }

    // ------------------------------------------------------------------ candidates

    /** FADED groups that pass every statistical rule and now need the provider's routine/event answer. */
    public static List<FadedProbe> fadedProbes(Input input) {
        LocalDate night = input.night();
        LocalDate h0 = night.minusDays(FADED_HISTORY_DAYS - 1L);
        List<Entry> entries = input.entries().stream().filter(e -> !e.date().isAfter(night))
                .sorted(Comparator.comparing(Entry::date).thenComparing(Entry::id)).toList();
        if (entries.isEmpty()) return List.of();
        LocalDate firstDate = entries.getFirst().date();
        record Ok(UUID group, List<Topic> mentions, List<LocalDate> dates, int silence) {}
        List<Ok> ok = new ArrayList<>();
        for (var group : mentions(input.topics(), h0, night).entrySet()) {
            Collection<Topic> hist = group.getValue().values();
            List<LocalDate> dates = hist.stream().map(Topic::date).distinct().sorted().toList();
            if (dates.size() < FADED_MIN_ENTRIES || days(dates.getFirst(), dates.getLast()) < FADED_MIN_SPAN_DAYS) continue;
            long maxGap = 0;
            for (int i = 1; i < dates.size(); i++) maxGap = Math.max(maxGap, days(dates.get(i - 1), dates.get(i)));
            if (maxGap > FADED_MAX_GAP_DAYS) continue;
            if (hist.stream().filter(t -> t.valence() > 0).count() < FADED_POSITIVE_SHARE * hist.size()) continue;
            LocalDate last = dates.getLast();
            int silence = (int) days(last, night);
            long writtenAfter = entries.stream().filter(e -> e.date().isAfter(last)).count();
            if (silence < FADED_SILENCE_DAYS || writtenAfter < FADED_MIN_WRITTEN) continue;
            List<Topic> sorted = hist.stream().sorted(Comparator.comparing(Topic::date)).toList();
            ok.add(new Ok(group.getKey(), sorted, dates, silence));
        }
        List<FadedProbe> out = new ArrayList<>();
        // The rate starts at the beginning of the data (window start or first entry, whichever is later), not at
        // the first mention, which would inflate it (spec/15 §4, fixed after G6 dev).
        LocalDate origin = h0.isAfter(firstDate) ? h0 : firstDate;
        for (Ok o : ok) {
            double rate = o.dates().size() / (double) (days(origin, o.dates().getLast()) + 1);
            double p = Math.exp(-rate * o.silence());
            if (p >= ALPHA / ok.size()) continue;
            LocalDate last = o.dates().getLast();
            out.add(new FadedProbe(o.group(), last, o.silence(), o.mentions(),
                    entries.stream().filter(e -> e.date().isAfter(last)).toList()));
        }
        return out;
    }

    /**
     * Every card the data supports tonight. {@code faded}: the provider's answer for a probe's group, for the
     * probe's last mention; a probe without an answer is not a card.
     */
    public static Map<String, Candidate> candidates(Input input, Map<UUID, FadedVerdict> faded) {
        LocalDate night = input.night();
        LocalDate w0 = windowStart(night);
        Map<String, Candidate> out = new LinkedHashMap<>();
        Map<UUID, Map<UUID, Topic>> window = mentions(input.topics(), w0, night);
        Map<UUID, List<Thought>> thoughtsByEntry = new HashMap<>();
        for (Thought t : input.thoughts()) thoughtsByEntry.computeIfAbsent(t.entryId(), k -> new ArrayList<>()).add(t);

        // --- EMOTION_LINK
        Map<UUID, Map<UUID, Topic>> eligible = new LinkedHashMap<>();
        window.forEach((g, ms) -> {
            List<LocalDate> ds = ms.values().stream().map(Topic::date).sorted().toList();
            if (ms.size() >= EL_MIN_ENTRIES && days(ds.getFirst(), ds.getLast()) >= EL_MIN_SPAN_DAYS) eligible.put(g, ms);
        });
        for (var group : eligible.entrySet()) {
            UUID g = group.getKey();
            Map<UUID, Topic> ms = group.getValue();
            for (String direction : List.of("NEG", "POS")) {
                List<Topic> hits = ms.values().stream().filter(t -> hit(direction, t.valence())).toList();
                int restHits = 0, restTotal = 0;
                for (var other : window.entrySet()) {
                    if (other.getKey().equals(g)) continue;
                    for (Topic t : other.getValue().values()) {
                        restTotal++;
                        if (hit(direction, t.valence())) restHits++;
                    }
                }
                double base = (restHits + 1) / (double) (restTotal + 2);
                int k = hits.size(), n = ms.size();
                double rate = k / (double) n;
                if (rate < EL_MIN_RATE || rate - base < EL_MIN_LIFT || binomialTail(k, n, base) >= ALPHA / eligible.size())
                    continue;
                String code = null;
                if ("NEG".equals(direction)) code = thoughtCode(hits, thoughtsByEntry);
                out.put("G:" + g, emotionLink(direction, g, code, hits, n, base, thoughtsByEntry, w0));
            }
        }

        // --- thinking patterns (spec 06 rules)
        List<ThinkingPatternRules.SignalPoint> points = input.thoughts().stream()
                .filter(t -> !t.date().isBefore(w0) && !t.date().isAfter(night))
                .map(t -> new ThinkingPatternRules.SignalPoint(t.signalId(), t.entryId(), t.code(), t.date(), t.confidence()))
                .toList();
        for (var stats : ThinkingPatternRules.stats(points, Map.of())) {
            if (!stats.eligible()) continue;
            Set<UUID> entries = new LinkedHashSet<>();
            stats.evidence().forEach(p -> entries.add(p.entryId()));
            out.put("C:" + stats.code(), new Candidate(Type.TP, null, stats.code(), entries, List.of(),
                    stats.evidence().stream().map(ThinkingPatternRules.SignalPoint::signalId).toList(), List.of(),
                    stats.quoteSignalIds(), stats.entryCount(), stats.entryCount(), null, stats.averageConfidence(),
                    stats.weekCount(), null, w0));
        }

        // --- FADED
        LocalDate h0 = night.minusDays(FADED_HISTORY_DAYS - 1L);
        for (FadedProbe probe : fadedProbes(input)) {
            FadedVerdict verdict = faded.get(probe.groupId());
            if (verdict == null || !verdict.faded()) continue;
            List<Topic> ms = probe.mentions();
            Set<UUID> entries = new LinkedHashSet<>();
            ms.forEach(t -> entries.add(t.entryId()));
            int positive = (int) ms.stream().filter(t -> t.valence() > 0).count();
            out.put("G:" + probe.groupId(), new Candidate(Type.FADED, probe.groupId(), null, entries,
                    ms.stream().map(Topic::signalId).toList(), List.of(), topicQuotes(ms), List.of(), ms.size(), positive,
                    null, null, weeks(ms.stream().map(Topic::date).toList()), probe.silenceDays(), h0));
        }
        return out;
    }

    private static boolean hit(String direction, int valence) {
        return "NEG".equals(direction) ? valence < 0 : valence > 0;
    }

    /** The code present in ≥ 3 negative mentions and ≥ 50% of them; the most frequent one, then alphabetical. */
    private static String thoughtCode(List<Topic> hits, Map<UUID, List<Thought>> thoughtsByEntry) {
        Map<String, Integer> counts = new TreeMap<>();
        for (Topic t : hits) {
            Set<String> codes = new HashSet<>();
            thoughtsByEntry.getOrDefault(t.entryId(), List.of()).forEach(s -> codes.add(s.code()));
            codes.forEach(c -> counts.merge(c, 1, Integer::sum));
        }
        String best = null;
        int bestCount = 0;
        for (var e : counts.entrySet()) if (e.getValue() > bestCount) { best = e.getKey(); bestCount = e.getValue(); }
        return best != null && bestCount >= THOUGHT_MIN && bestCount >= THOUGHT_SHARE * hits.size() ? best : null;
    }

    private static Candidate emotionLink(String direction, UUID group, String code, List<Topic> hits, int total,
                                         double base, Map<UUID, List<Thought>> thoughtsByEntry, LocalDate w0) {
        Type type = "POS".equals(direction) ? Type.EL_POS : code == null ? Type.EL_NEG : Type.EL_NEG_THOUGHT;
        Set<UUID> entries = new LinkedHashSet<>();
        hits.forEach(t -> entries.add(t.entryId()));
        List<UUID> thoughtSignals = new ArrayList<>();
        BigDecimal confidence = null;
        if (code != null) {
            BigDecimal sum = BigDecimal.ZERO;
            int count = 0;
            for (Topic t : hits) {
                Optional<Thought> best = bestThought(thoughtsByEntry.getOrDefault(t.entryId(), List.of()), code);
                if (best.isEmpty()) continue;
                thoughtSignals.add(best.get().signalId());
                sum = sum.add(best.get().confidence());
                count++;
            }
            confidence = sum.divide(BigDecimal.valueOf(count), 4, RoundingMode.HALF_UP);
        }
        List<UUID> quoteTopics = new ArrayList<>(), quoteThoughts = new ArrayList<>();
        List<Topic> newest = hits.stream().sorted(Comparator.comparing(Topic::date).reversed()).toList();
        for (Topic t : newest) {
            if (quoteTopics.size() + quoteThoughts.size() == MAX_QUOTES) break;
            Optional<Thought> thought = code == null ? Optional.empty()
                    : bestThought(thoughtsByEntry.getOrDefault(t.entryId(), List.of()), code);
            if (thought.isPresent()) quoteThoughts.add(thought.get().signalId());
            else if (t.hasQuote()) quoteTopics.add(t.signalId());
        }
        return new Candidate(type, group, code, entries, hits.stream().map(Topic::signalId).toList(), thoughtSignals,
                quoteTopics, quoteThoughts, total, hits.size(),
                BigDecimal.valueOf(base).setScale(4, RoundingMode.HALF_UP), confidence,
                weeks(hits.stream().map(Topic::date).toList()), null, w0);
    }

    private static Optional<Thought> bestThought(List<Thought> thoughts, String code) {
        return thoughts.stream().filter(s -> s.code().equals(code))
                .max(Comparator.comparing(Thought::confidence).thenComparing(Thought::signalId, Comparator.reverseOrder()));
    }

    private static List<UUID> topicQuotes(List<Topic> mentions) {
        return mentions.stream().filter(Topic::hasQuote).sorted(Comparator.comparing(Topic::date).reversed())
                .limit(MAX_QUOTES).map(Topic::signalId).toList();
    }

    private static int weeks(List<LocalDate> dates) {
        Set<String> weeks = new HashSet<>();
        for (LocalDate d : dates)
            weeks.add(d.get(IsoFields.WEEK_BASED_YEAR) + "-" + d.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
        return weeks.size();
    }

    // ------------------------------------------------------------------ keeping a live card

    /** Looser than showing a new card, so cards do not flicker (spec/15 §4 "Giữ thẻ"). */
    public static boolean stillSupported(Input input, Card card) {
        LocalDate night = input.night();
        LocalDate w0 = windowStart(night);
        return switch (card.type()) {
            case EL_NEG, EL_NEG_THOUGHT, EL_POS -> {
                Map<UUID, Topic> ms = mentions(input.topics(), w0, night).getOrDefault(card.groupId(), Map.of());
                String direction = card.type().direction();
                long k = ms.values().stream().filter(t -> hit(direction, t.valence())).count();
                yield k >= KEEP_MIN_HITS && k >= KEEP_MIN_RATE * ms.size();
            }
            case TP -> input.thoughts().stream()
                    .filter(t -> t.code().equals(card.code()) && !t.date().isBefore(w0) && !t.date().isAfter(night))
                    .map(Thought::entryId).distinct().count() >= KEEP_MIN_HITS;
            case FADED -> input.topics().stream().noneMatch(t -> card.groupId().equals(t.groupId())
                    && !t.date().isBefore(card.createdOn()) && !t.date().isAfter(night));
        };
    }

    /** Days since the group's last mention, for a FADED card that stays live. */
    static int silenceDays(Input input, UUID groupId) {
        return input.topics().stream().filter(t -> groupId.equals(t.groupId()) && !t.date().isAfter(input.night()))
                .map(Topic::date).max(Comparator.naturalOrder())
                .map(last -> (int) days(last, input.night())).orElse(FADED_HISTORY_DAYS);
    }

    // ------------------------------------------------------------------ the night's plan

    /**
     * What tonight changes: follow merges, refresh or retire live cards, add at most one new card. Shared display
     * rules for every card type: at most {@link #MAX_LIVE} live cards and one new card every {@link #NEW_EVERY_DAYS}
     * days; one live card per group and per code; hidden keys never return; NOT_REALLY keeps a key quiet for 60
     * days; a retired key waits {@link #COOLDOWN_DAYS} days. Cards with a plan are never retired by the data.
     */
    public static Plan plan(Input input, Map<String, Candidate> candidates, List<Card> cards) {
        LocalDate night = input.night();
        List<Supersede> supersedes = new ArrayList<>();
        List<Retarget> retargets = new ArrayList<>();
        List<Update> updates = new ArrayList<>();
        List<Silence> silences = new ArrayList<>();
        Set<String> hidden = new HashSet<>(), quiet = new HashSet<>(), cooling = new HashSet<>();
        boolean recentNewCard = false;
        for (Card c : cards) {
            if ("HIDDEN".equals(c.status())) hidden.add(c.key());
            if ("NOT_REALLY".equals(c.feedback()) && c.feedbackOn() != null
                    && days(c.feedbackOn(), night) < NOT_REALLY_QUIET_DAYS) quiet.add(c.key());
            if ("SUPERSEDED".equals(c.status()) && c.supersededOn() != null
                    && days(c.supersededOn(), night) < COOLDOWN_DAYS) cooling.add(c.key());
            if (days(c.createdOn(), night) < NEW_EVERY_DAYS) recentNewCard = true;
        }

        // Merges: a live card follows its group into the kept group; two cards on one group keep the one with a
        // plan, otherwise the older one.
        Map<String, Card> live = new LinkedHashMap<>();
        List<Card> active = cards.stream().filter(Card::live)
                .sorted(Comparator.comparing((Card c) -> !c.hasPlan()).thenComparing(Card::createdOn)
                        .thenComparing(Card::id)).toList();
        for (Card c : active) {
            // Topic data deleted after journey consent was withdrawn: the card has nothing left to stand on.
            if (c.type().topical() && c.groupId() == null) {
                supersedes.add(new Supersede(c.id(), "ORPHANED"));
                continue;
            }
            if (live.containsKey(c.key())) {
                supersedes.add(new Supersede(c.id(), "MERGED"));
                continue;
            }
            if (c.type().topical() && !c.groupId().equals(c.storedGroupId())) retargets.add(new Retarget(c.id(), c.groupId()));
            live.put(c.key(), c);
        }

        // Refresh, keep or retire each live card.
        Map<String, Set<UUID>> liveEvidence = new LinkedHashMap<>();
        Map<String, Type> liveType = new HashMap<>();
        Map<String, String> liveCode = new HashMap<>();
        Map<String, Boolean> livePlan = new HashMap<>();
        Map<String, UUID> liveId = new HashMap<>();
        for (Card c : live.values()) {
            Candidate fresh = candidates.get(c.key());
            if (fresh != null && fresh.type().cardType().equals(c.type().cardType())
                    && java.util.Objects.equals(fresh.type().direction(), c.type().direction())) {
                updates.add(new Update(c.id(), fresh));
                liveEvidence.put(c.key(), fresh.evidenceEntries());
                liveType.put(c.key(), fresh.type());
                liveCode.put(c.key(), fresh.code());
            } else if (c.hasPlan() || stillSupported(input, c)) {
                if (c.type() == Type.FADED) silences.add(new Silence(c.id(), silenceDays(input, c.groupId())));
                liveEvidence.put(c.key(), c.evidenceEntries());
                liveType.put(c.key(), c.type());
                liveCode.put(c.key(), c.code());
            } else {
                supersedes.add(new Supersede(c.id(), "SUPERSEDED"));
                cooling.add(c.key());
                continue;
            }
            livePlan.put(c.key(), c.hasPlan());
            liveId.put(c.key(), c.id());
        }
        // A refreshed emotion card that gained a thinking pattern already held by a live card: replace that
        // thinking-pattern card when it has no plan (an upgrade), otherwise drop the pattern from the emotion card.
        for (int i = 0; i < updates.size(); i++) {
            Update u = updates.get(i);
            String code = u.candidate().code();
            if (code == null || !u.candidate().type().topical()) continue;
            String holder = holderOf(code, liveCode, u.candidate().key());
            if (holder == null) continue;
            if (liveType.get(holder) == Type.TP && !livePlan.get(holder)) {
                supersedes.add(new Supersede(liveId.get(holder), "UPGRADED"));
                dropLive(holder, liveEvidence, liveType, liveCode, livePlan, liveId);
            } else {
                Candidate stripped = withoutThought(u.candidate());
                updates.set(i, new Update(u.cardId(), stripped));
                liveType.put(stripped.key(), stripped.type());
                liveCode.put(stripped.key(), null);
            }
        }

        // At most one new card.
        Optional<Candidate> create = Optional.empty();
        if (!recentNewCard) {
            List<Candidate> ranked = candidates.values().stream()
                    .filter(c -> !liveEvidence.containsKey(c.key()) && !hidden.contains(c.key())
                            && !quiet.contains(c.key()) && !cooling.contains(c.key()))
                    .sorted(Comparator.comparingInt((Candidate c) -> c.type().priority)
                            .thenComparing(c -> -c.evidenceEntries().size()).thenComparing(Candidate::key))
                    .toList();
            for (Candidate c : ranked) {
                String upgrade = null;
                boolean blocked = false;
                for (var l : liveEvidence.entrySet()) {
                    if (overlap(c.evidenceEntries(), l.getValue()) < OVERLAP) continue;
                    if (c.type() == Type.EL_NEG_THOUGHT && liveType.get(l.getKey()) == Type.TP
                            && c.code().equals(liveCode.get(l.getKey())) && !livePlan.get(l.getKey()))
                        upgrade = l.getKey();
                    else blocked = true;
                }
                if (blocked || liveEvidence.size() >= MAX_LIVE && upgrade == null) continue;
                Candidate chosen = c;
                if (c.code() != null) {
                    String holder = holderOf(c.code(), liveCode, c.key());
                    if (holder != null && !holder.equals(upgrade)) {
                        if (!c.type().topical()) continue;  // a thinking-pattern card whose code is already shown
                        chosen = withoutThought(c);
                    }
                }
                if (upgrade != null && chosen.code() != null) {
                    supersedes.add(new Supersede(liveId.get(upgrade), "UPGRADED"));
                    dropLive(upgrade, liveEvidence, liveType, liveCode, livePlan, liveId);
                } else if (liveEvidence.size() >= MAX_LIVE) {
                    continue;
                }
                create = Optional.of(chosen);
                break;
            }
        }
        return new Plan(List.copyOf(supersedes), List.copyOf(retargets), List.copyOf(updates), List.copyOf(silences),
                create);
    }

    private static String holderOf(String code, Map<String, String> liveCode, String self) {
        for (var e : liveCode.entrySet())
            if (!e.getKey().equals(self) && code.equals(e.getValue())) return e.getKey();
        return null;
    }

    private static void dropLive(String key, Map<String, Set<UUID>> evidence, Map<String, Type> type,
                                 Map<String, String> code, Map<String, Boolean> plan, Map<String, UUID> id) {
        evidence.remove(key); type.remove(key); code.remove(key); plan.remove(key); id.remove(key);
    }

    static Candidate withoutThought(Candidate c) {
        if (c.type() != Type.EL_NEG_THOUGHT) return c;
        return new Candidate(Type.EL_NEG, c.groupId(), null, c.evidenceEntries(), c.topicSignals(), List.of(),
                c.quoteTopicSignals(), List.of(), c.total(), c.hits(), c.baseRate(), null, c.weekCount(),
                c.silenceDays(), c.periodStart());
    }

    private static double overlap(Set<UUID> candidate, Set<UUID> live) {
        if (candidate.isEmpty()) return 0;
        int shared = 0;
        for (UUID id : candidate) if (live.contains(id)) shared++;
        return shared / (double) candidate.size();
    }

    // ------------------------------------------------------------------ follow-up (B6, pattern-lab/lab/progress.py)

    public static final int PROGRESS_DAYS = 28;
    public static final int PROGRESS_MIN_AFTER = 4;
    public static final double PROGRESS_DROP = 0.30;
    public static final double PROGRESS_ALPHA = 0.05;

    /** Only negative emotion cards and thinking-pattern cards have something that can get lighter. */
    public static boolean tracked(Type type) {
        return type == Type.EL_NEG || type == Type.EL_NEG_THOUGHT || type == Type.TP;
    }

    /**
     * Before = the 28 days before the plan started, after = from the start to today (at most 28 days). Emotion
     * cards count negative mentions of the group; thinking-pattern cards count entries with the code among all
     * entries read. Recomputed every night; final once the 28 days are over.
     */
    public static Progress progress(Input input, Card card, LocalDate planStart) {
        if (!tracked(card.type())) throw new IllegalArgumentException("Card type is not followed up");
        LocalDate night = input.night();
        LocalDate b0 = planStart.minusDays(PROGRESS_DAYS), b1 = planStart.minusDays(1);
        LocalDate lastDay = planStart.plusDays(PROGRESS_DAYS - 1L);
        LocalDate a1 = night.isBefore(lastDay) ? night : lastDay;
        int[] before = counts(input, card, b0, b1), after = counts(input, card, planStart, a1);
        boolean done = a1.equals(lastDay);
        int a = before[0], n1 = before[1], c = after[0], n2 = after[1];
        if (n2 < PROGRESS_MIN_AFTER || n1 == 0) return new Progress("CHUA_DU", a, n1, c, n2, null, done);
        double drop = a / (double) n1 - c / (double) n2;
        double p = fisherLess(a, n1 - a, c, n2 - c);
        String verdict = drop >= PROGRESS_DROP && p < PROGRESS_ALPHA ? "TOT_LEN" : "CHUA_DOI";
        return new Progress(verdict, a, n1, c, n2, BigDecimal.valueOf(Math.min(1, p)).setScale(6, RoundingMode.HALF_UP),
                done);
    }

    private static int[] counts(Input input, Card card, LocalDate from, LocalDate to) {
        if (to.isBefore(from)) return new int[]{0, 0};
        if (card.type() == Type.TP) {
            Set<UUID> all = new HashSet<>(), with = new HashSet<>();
            for (Entry e : input.entries()) if (!e.date().isBefore(from) && !e.date().isAfter(to)) all.add(e.id());
            for (Thought t : input.thoughts())
                if (t.code().equals(card.code()) && all.contains(t.entryId())) with.add(t.entryId());
            return new int[]{with.size(), all.size()};
        }
        Map<UUID, Topic> ms = mentions(input.topics(), from, to).getOrDefault(card.groupId(), Map.of());
        return new int[]{(int) ms.values().stream().filter(t -> t.valence() < 0).count(), ms.size()};
    }

    // ------------------------------------------------------------------ statistics

    /** P(X ≥ k) for X ~ Binomial(n, p). */
    public static double binomialTail(int k, int n, double p) {
        if (k <= 0) return 1;
        if (k > n) return 0;
        double total = 0;
        for (int i = k; i <= n; i++) total += Math.exp(logChoose(n, i) + i * Math.log(p) + (n - i) * Math.log1p(-p));
        return Math.min(1, total);
    }

    /**
     * One-sided Fisher exact test that the "after" rate c/(c+d) is lower than the "before" rate a/(a+b);
     * table [[a, b], [c, d]] with rows before/after and columns yes/no.
     */
    public static double fisherLess(int a, int b, int c, int d) {
        int n1 = a + b, n2 = c + d, k = a + c;
        double logTotal = logChoose(n1 + n2, k);
        double sum = 0;
        for (int x = Math.max(a, k - n2); x <= Math.min(k, n1); x++)
            sum += Math.exp(logChoose(n1, x) + logChoose(n2, k - x) - logTotal);
        return Math.min(1, sum);
    }

    private static double logChoose(int n, int k) {
        if (k < 0 || k > n) return Double.NEGATIVE_INFINITY;
        double out = 0;
        for (int i = 1; i <= Math.min(k, n - k); i++) out += Math.log(n - Math.min(k, n - k) + i) - Math.log(i);
        return out;
    }

    private static long days(LocalDate from, LocalDate to) {
        return ChronoUnit.DAYS.between(from, to);
    }
}
