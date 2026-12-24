package com.mylog.insight.infrastructure.persistence;

import com.mylog.analysis.application.TopicGroupingAi;
import com.mylog.insight.application.JourneyCardStore;
import com.mylog.insight.domain.JourneyCardRules;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Native SQL over V22 and V25 for journey cards. Only entries that are saved, not deleted, screened NORMAL/LOW
 * and read by the journey reader at their current content version count. Topic signals already point at the
 * group kept after merges; a card may still point at a merged group and is resolved here. Transactions are
 * opened by {@code JourneyCardService}; the methods it calls outside a transaction open their own.
 */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaJourneyCardStore implements JourneyCardStore {
    static final String LABEL_FIELD = "pattern_recognitions.topic_label";
    /** Must match the fields the analysis module encrypts with. */
    static final String GROUP_NAME_FIELD = "topic_groups.name";
    static final String TOPIC_SUBJECT_FIELD = "entry_topic_signals.subject";
    static final String TOPIC_QUOTE_FIELD = "entry_topic_signals.quote";
    private static final String READABLE = "j.deleted_at IS NULL AND j.entry_status='SAVED' AND j.risk_level IN ('NORMAL','LOW')";

    private final EntityManager em;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;

    JpaJourneyCardStore(EntityManager em, SensitiveDataCipher cipher, IdGenerator ids) {
        this.em = em; this.cipher = cipher; this.ids = ids;
    }

    private static final String ROW_COLUMNS = """
            r.id, r.card_type, r.direction, r.pattern_code, r.period_start, r.period_end, r.user_feedback, r.entry_count,
            r.week_count, r.hit_count, r.base_rate, r.silence_days, r.encrypted_narrative, r.narrative_iv,
            r.narrative_wrapped_key, r.narrative_key_version, r.generated_by, r.knowledge_version_id, r.plan_goal_id,
            r.plan_started_at, r.created_at, r.updated_at, r.encrypted_topic_label, r.topic_label_iv,
            r.topic_label_wrapped_key, r.topic_label_key_version, p.verdict, p.before_hits, p.before_total, p.after_hits,
            p.after_total, p.final, p.checked_on""";

    @Override @Transactional(readOnly = true)
    public List<CardRow> active(UUID userId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT " + ROW_COLUMNS + """
                 FROM pattern_recognitions r LEFT JOIN pattern_recognition_progress p ON p.recognition_id=r.id
                WHERE r.user_id=?1 AND r.status='ACTIVE' ORDER BY r.created_at, r.id
                """).setParameter(1, userId).getResultList();
        return rows.stream().map(row -> row(userId, row)).toList();
    }

    @Override @Transactional(readOnly = true)
    public Optional<CardRow> findActive(UUID userId, UUID cardId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT " + ROW_COLUMNS + """
                 FROM pattern_recognitions r LEFT JOIN pattern_recognition_progress p ON p.recognition_id=r.id
                WHERE r.id=?1 AND r.user_id=?2 AND r.status='ACTIVE'
                """).setParameter(1, cardId).setParameter(2, userId).getResultList();
        return rows.stream().findFirst().map(row -> row(userId, row));
    }

    private CardRow row(UUID userId, Object[] row) {
        UUID id = (UUID) row[0];
        String narrative = cipher.decrypt(JpaThinkingPatternStore.NARRATIVE_FIELD, userId, id,
                new SensitiveDataCipher.Encrypted((byte[]) row[12], (byte[]) row[13], (byte[]) row[14], (String) row[15]));
        String label = row[22] == null ? null : cipher.decrypt(LABEL_FIELD, userId, id,
                new SensitiveDataCipher.Encrypted((byte[]) row[22], (byte[]) row[23], (byte[]) row[24], (String) row[25]));
        ProgressRow progress = row[26] == null ? null : new ProgressRow((String) row[26], ((Number) row[27]).intValue(),
                ((Number) row[28]).intValue(), ((Number) row[29]).intValue(), ((Number) row[30]).intValue(),
                Boolean.TRUE.equals(row[31]), (LocalDate) row[32]);
        return new CardRow(id, JourneyCardRules.Type.of((String) row[1], (String) row[2], (String) row[3]),
                (String) row[3], label, (LocalDate) row[4], (LocalDate) row[5], (String) row[6],
                ((Number) row[7]).intValue(), ((Number) row[8]).intValue(),
                row[9] == null ? null : ((Number) row[9]).intValue(), (BigDecimal) row[10],
                row[11] == null ? null : ((Number) row[11]).intValue(), narrative, (String) row[16], (UUID) row[17],
                (UUID) row[18], toInstant(row[19]), toInstant(row[20]), toInstant(row[21]), quotes(userId, id), progress);
    }

    /** Shown quotes of thought and topic evidence whose entries still exist, newest first, at most two. */
    private List<com.mylog.insight.application.ThinkingPatternStore.Quote> quotes(UUID userId, UUID cardId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT 'T', s.id, s.encrypted_quote, s.quote_iv, s.quote_wrapped_key, s.quote_key_version, j.local_date
                FROM pattern_recognition_evidence e
                JOIN entry_pattern_signals s ON s.id=e.signal_id AND s.user_id=?2
                JOIN journal_entries j ON j.id=s.journal_entry_id AND j.deleted_at IS NULL
                WHERE e.recognition_id=?1 AND e.shown_as_quote
                UNION ALL
                SELECT 'S', s.id, s.encrypted_quote, s.quote_iv, s.quote_wrapped_key, s.quote_key_version, j.local_date
                FROM pattern_recognition_topic_evidence e
                JOIN entry_topic_signals s ON s.id=e.topic_signal_id AND s.user_id=?2 AND s.encrypted_quote IS NOT NULL
                JOIN journal_entries j ON j.id=s.journal_entry_id AND j.deleted_at IS NULL
                WHERE e.recognition_id=?1 AND e.shown_as_quote
                ORDER BY 7 DESC, 2 LIMIT 2
                """).setParameter(1, cardId).setParameter(2, userId).getResultList();
        List<com.mylog.insight.application.ThinkingPatternStore.Quote> out = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            String field = "T".equals(row[0]) ? JpaThinkingPatternStore.QUOTE_FIELD : TOPIC_QUOTE_FIELD;
            out.add(new com.mylog.insight.application.ThinkingPatternStore.Quote(cipher.decrypt(field, userId, (UUID) row[1],
                    new SensitiveDataCipher.Encrypted((byte[]) row[2], (byte[]) row[3], (byte[]) row[4], (String) row[5])),
                    (LocalDate) row[6]));
        }
        return out;
    }

    @Override
    public void lock(UUID userId) {
        em.createNativeQuery("SELECT pg_advisory_xact_lock(hashtextextended(?1,0))")
                .setParameter(1, userId + ":thinking-patterns").getSingleResult();
    }

    @Override
    public Snapshot load(UUID userId, LocalDate from, LocalDate to, String readingVersion, String timezone) {
        @SuppressWarnings("unchecked")
        List<Object[]> entryRows = em.createNativeQuery("""
                SELECT j.id, j.local_date, j.content_version FROM journal_entries j
                JOIN entry_pattern_extractions x ON x.journal_entry_id=j.id AND x.user_id=j.user_id
                    AND x.taxonomy_version=?2 AND x.content_version=j.content_version
                WHERE j.user_id=?1 AND j.local_date BETWEEN ?3 AND ?4 AND %s
                ORDER BY j.local_date, j.id
                """.formatted(READABLE)).setParameter(1, userId).setParameter(2, readingVersion)
                .setParameter(3, from).setParameter(4, to).getResultList();
        List<JourneyCardRules.Entry> entries = new ArrayList<>(entryRows.size());
        for (Object[] row : entryRows)
            entries.add(new JourneyCardRules.Entry((UUID) row[0], (LocalDate) row[1], ((Number) row[2]).intValue()));

        @SuppressWarnings("unchecked")
        List<Object[]> topicRows = em.createNativeQuery("""
                SELECT s.id, s.journal_entry_id, j.local_date, s.group_id, s.valence, s.position,
                    s.encrypted_quote IS NOT NULL
                FROM entry_topic_signals s
                JOIN entry_pattern_extractions x ON x.id=s.extraction_id
                JOIN journal_entries j ON j.id=s.journal_entry_id AND j.user_id=s.user_id
                WHERE s.user_id=?1 AND x.taxonomy_version=?2 AND x.content_version=j.content_version
                    AND s.group_id IS NOT NULL AND j.local_date BETWEEN ?3 AND ?4 AND %s
                ORDER BY j.local_date, s.journal_entry_id, s.position
                """.formatted(READABLE)).setParameter(1, userId).setParameter(2, readingVersion)
                .setParameter(3, from).setParameter(4, to).getResultList();
        List<JourneyCardRules.Topic> topics = new ArrayList<>(topicRows.size());
        for (Object[] row : topicRows)
            topics.add(new JourneyCardRules.Topic((UUID) row[0], (UUID) row[1], (LocalDate) row[2], (UUID) row[3],
                    ((Number) row[4]).intValue(), ((Number) row[5]).intValue(), Boolean.TRUE.equals(row[6])));

        @SuppressWarnings("unchecked")
        List<Object[]> thoughtRows = em.createNativeQuery("""
                SELECT s.id, s.journal_entry_id, j.local_date, s.pattern_code, s.confidence
                FROM entry_pattern_signals s
                JOIN entry_pattern_extractions x ON x.id=s.extraction_id
                JOIN journal_entries j ON j.id=s.journal_entry_id AND j.user_id=s.user_id
                WHERE s.user_id=?1 AND x.taxonomy_version=?2 AND x.content_version=j.content_version
                    AND j.local_date BETWEEN ?3 AND ?4 AND %s
                ORDER BY j.local_date, s.id
                """.formatted(READABLE)).setParameter(1, userId).setParameter(2, readingVersion)
                .setParameter(3, from).setParameter(4, to).getResultList();
        List<JourneyCardRules.Thought> thoughts = new ArrayList<>(thoughtRows.size());
        for (Object[] row : thoughtRows)
            thoughts.add(new JourneyCardRules.Thought((UUID) row[0], (UUID) row[1], (LocalDate) row[2],
                    (String) row[3], (BigDecimal) row[4]));

        return new Snapshot(new JourneyCardRules.Input(to, entries, topics, thoughts), cards(userId, ZoneId.of(timezone)));
    }

    private List<StoredCard> cards(UUID userId, ZoneId zone) {
        @SuppressWarnings("unchecked")
        List<Object[]> groupRows = em.createNativeQuery("SELECT id, merged_into_id FROM topic_groups WHERE user_id=?1")
                .setParameter(1, userId).getResultList();
        Map<UUID, UUID> mergedInto = new HashMap<>();
        for (Object[] row : groupRows) if (row[1] != null) mergedInto.put((UUID) row[0], (UUID) row[1]);

        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT r.id, r.card_type, r.direction, r.pattern_code, r.topic_group_id, r.status, r.user_feedback,
                    r.feedback_at, r.plan_goal_id IS NOT NULL, r.plan_started_at, r.created_at, r.superseded_at,
                    r.encrypted_topic_label, r.topic_label_iv, r.topic_label_wrapped_key, r.topic_label_key_version,
                    COALESCE(p.final, false)
                FROM pattern_recognitions r LEFT JOIN pattern_recognition_progress p ON p.recognition_id=r.id
                WHERE r.user_id=?1 ORDER BY r.created_at, r.id
                """).setParameter(1, userId).getResultList();
        Map<UUID, Set<UUID>> evidence = liveEvidence(userId);
        List<StoredCard> out = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            UUID id = (UUID) row[0];
            String status = (String) row[5];
            UUID stored = (UUID) row[4];
            UUID root = stored;
            for (int hops = 0; root != null && mergedInto.containsKey(root) && hops < 1000; hops++) root = mergedInto.get(root);
            boolean live = "ACTIVE".equals(status);
            String label = live && row[12] != null ? cipher.decrypt(LABEL_FIELD, userId, id, new SensitiveDataCipher.Encrypted(
                    (byte[]) row[12], (byte[]) row[13], (byte[]) row[14], (String) row[15])) : null;
            var card = new JourneyCardRules.Card(id, JourneyCardRules.Type.of((String) row[1], (String) row[2], (String) row[3]),
                    (String) row[3], root, stored, status, (String) row[6], date(row[7], zone), Boolean.TRUE.equals(row[8]),
                    date(row[10], zone), date(row[11], zone), evidence.getOrDefault(id, Set.of()));
            out.add(new StoredCard(card, label, date(row[9], zone), Boolean.TRUE.equals(row[16])));
        }
        return out;
    }

    /** Entries behind each live card, through thinking-pattern and topic evidence of entries that still exist. */
    private Map<UUID, Set<UUID>> liveEvidence(UUID userId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT e.recognition_id, s.journal_entry_id FROM pattern_recognition_evidence e
                JOIN entry_pattern_signals s ON s.id=e.signal_id AND s.user_id=?1
                JOIN pattern_recognitions r ON r.id=e.recognition_id AND r.user_id=?1 AND r.status='ACTIVE'
                UNION
                SELECT e.recognition_id, s.journal_entry_id FROM pattern_recognition_topic_evidence e
                JOIN entry_topic_signals s ON s.id=e.topic_signal_id AND s.user_id=?1
                JOIN pattern_recognitions r ON r.id=e.recognition_id AND r.user_id=?1 AND r.status='ACTIVE'
                """).setParameter(1, userId).getResultList();
        Map<UUID, Set<UUID>> out = new HashMap<>();
        for (Object[] row : rows) out.computeIfAbsent((UUID) row[0], k -> new HashSet<>()).add((UUID) row[1]);
        return out;
    }

    @Override @Transactional(readOnly = true)
    public Optional<String> groupName(UUID userId, UUID groupId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT encrypted_name, name_iv, name_wrapped_key, name_key_version FROM topic_groups
                WHERE id=?1 AND user_id=?2 AND status='ACTIVE'
                """).setParameter(1, groupId).setParameter(2, userId).getResultList();
        return rows.stream().findFirst().map(row -> cipher.decrypt(GROUP_NAME_FIELD, userId, groupId,
                new SensitiveDataCipher.Encrypted((byte[]) row[0], (byte[]) row[1], (byte[]) row[2], (String) row[3])));
    }

    @Override @Transactional(readOnly = true)
    public Map<UUID, TopicText> topicTexts(UUID userId, Collection<UUID> signalIds) {
        Map<UUID, TopicText> out = new LinkedHashMap<>();
        if (signalIds.isEmpty()) return out;
        List<Object[]> rows = new ArrayList<>();
        for (UUID signalId : new LinkedHashSet<>(signalIds)) {
            @SuppressWarnings("unchecked")
            List<Object[]> found = em.createNativeQuery("""
                    SELECT id, encrypted_subject, subject_iv, subject_wrapped_key, subject_key_version,
                        encrypted_quote, quote_iv, quote_wrapped_key, quote_key_version
                    FROM entry_topic_signals WHERE user_id=?1 AND id=?2
                    """).setParameter(1, userId).setParameter(2, signalId).getResultList();
            rows.addAll(found);
        }
        for (Object[] row : rows) {
            UUID id = (UUID) row[0];
            String subject = cipher.decrypt(TOPIC_SUBJECT_FIELD, userId, id, new SensitiveDataCipher.Encrypted(
                    (byte[]) row[1], (byte[]) row[2], (byte[]) row[3], (String) row[4]));
            String quote = row[5] == null ? null : cipher.decrypt(TOPIC_QUOTE_FIELD, userId, id,
                    new SensitiveDataCipher.Encrypted((byte[]) row[5], (byte[]) row[6], (byte[]) row[7], (String) row[8]));
            out.put(id, new TopicText(subject, quote));
        }
        return out;
    }

    @Override @Transactional(readOnly = true)
    public List<FadedCheck> fadedChecks(UUID userId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT group_id, last_mention_on, checked_on, kind, still_mentioned FROM faded_checks WHERE user_id=?1
                """).setParameter(1, userId).getResultList();
        List<FadedCheck> out = new ArrayList<>(rows.size());
        for (Object[] row : rows)
            out.add(new FadedCheck((UUID) row[0], (LocalDate) row[1], (LocalDate) row[2], (String) row[3],
                    Boolean.TRUE.equals(row[4])));
        return out;
    }

    @Override @Transactional
    public void saveFadedCheck(UUID userId, FadedCheck check, String promptVersion, Instant now) {
        // Only for a group of this user that still exists (topic data may have been deleted meanwhile).
        em.createNativeQuery("""
                INSERT INTO faded_checks(group_id,last_mention_on,user_id,checked_on,kind,still_mentioned,prompt_version,created_at)
                SELECT g.id, ?3, g.user_id, ?4, ?5, ?6, ?7, ?8 FROM topic_groups g WHERE g.id=?1 AND g.user_id=?2
                ON CONFLICT (group_id, last_mention_on) DO UPDATE SET checked_on=EXCLUDED.checked_on, kind=EXCLUDED.kind,
                    still_mentioned=EXCLUDED.still_mentioned, prompt_version=EXCLUDED.prompt_version
                """).setParameter(1, check.groupId()).setParameter(2, userId).setParameter(3, check.lastMention())
                .setParameter(4, check.checkedOn()).setParameter(5, check.kind()).setParameter(6, check.stillMentioned())
                .setParameter(7, promptVersion).setParameter(8, Timestamp.from(now)).executeUpdate();
    }

    @Override
    public Optional<UUID> approvedKnowledgeVersion(String topicCode, String locale, Instant now) {
        @SuppressWarnings("unchecked")
        List<UUID> rows = em.createNativeQuery("""
                SELECT v.id FROM knowledge_versions v JOIN knowledge_items i ON i.id=v.item_id
                WHERE i.topic_code=?1 AND i.locale=?2 AND i.status='ACTIVE' AND v.status='APPROVED'
                    AND v.approved_at<=?3 AND (v.effective_from IS NULL OR v.effective_from<=?3)
                    AND (v.effective_to IS NULL OR v.effective_to>?3)
                ORDER BY v.approved_at DESC LIMIT 1
                """, UUID.class).setParameter(1, topicCode).setParameter(2, locale)
                .setParameter(3, Timestamp.from(now)).getResultList();
        return rows.stream().findFirst();
    }

    @Override
    public void supersede(UUID userId, List<UUID> cardIds, Instant now) {
        for (UUID id : cardIds)
            em.createNativeQuery("""
                    UPDATE pattern_recognitions SET status='SUPERSEDED', superseded_at=?3, updated_at=?3
                    WHERE id=?1 AND user_id=?2 AND status='ACTIVE'
                    """).setParameter(1, id).setParameter(2, userId).setParameter(3, Timestamp.from(now)).executeUpdate();
    }

    @Override
    public void retarget(UUID userId, UUID cardId, UUID groupId, Instant now) {
        em.createNativeQuery("""
                UPDATE pattern_recognitions SET topic_group_id=?3, updated_at=?4
                WHERE id=?1 AND user_id=?2 AND status='ACTIVE'
                    AND EXISTS (SELECT 1 FROM topic_groups g WHERE g.id=?3 AND g.user_id=?2 AND g.status='ACTIVE')
                """).setParameter(1, cardId).setParameter(2, userId).setParameter(3, groupId)
                .setParameter(4, Timestamp.from(now)).executeUpdate();
    }

    @Override
    public UUID create(UUID userId, String taxonomyVersion, Write write, Instant now) {
        UUID id = ids.next();
        var narrative = cipher.encrypt(JpaThinkingPatternStore.NARRATIVE_FIELD, userId, id, write.narrative());
        var label = write.type().topical() ? cipher.encrypt(LABEL_FIELD, userId, id, write.label()) : null;
        em.createNativeQuery("""
                INSERT INTO pattern_recognitions(id,user_id,pattern_code,taxonomy_version,period_start,period_end,timezone,
                    status,entry_count,week_count,average_confidence,knowledge_version_id,encrypted_narrative,narrative_iv,
                    narrative_wrapped_key,narrative_key_version,generated_by,created_at,updated_at,card_type,direction,
                    topic_group_id,encrypted_topic_label,topic_label_iv,topic_label_wrapped_key,topic_label_key_version,
                    hit_count,base_rate,silence_days)
                SELECT ?1,?2,cast(?3 as varchar),?4,?5,?6,?7,'ACTIVE',?8,?9,cast(?10 as numeric),cast(?11 as uuid),?12,?13,
                    ?14,?15,'TEMPLATE',?16,?16,?17,cast(?18 as varchar),cast(?19 as uuid),cast(?20 as bytea),
                    cast(?21 as bytea),cast(?22 as bytea),cast(?23 as varchar),cast(?24 as integer),cast(?25 as numeric),
                    cast(?26 as integer)
                WHERE cast(?19 as uuid) IS NULL
                    OR EXISTS (SELECT 1 FROM topic_groups g WHERE g.id=cast(?19 as uuid) AND g.user_id=?2 AND g.status='ACTIVE')
                """).setParameter(1, id).setParameter(2, userId).setParameter(3, write.code())
                .setParameter(4, taxonomyVersion).setParameter(5, write.periodStart()).setParameter(6, write.periodEnd())
                .setParameter(7, write.timezone()).setParameter(8, write.entryCount()).setParameter(9, write.weekCount())
                .setParameter(10, write.averageConfidence()).setParameter(11, write.knowledgeVersionId())
                .setParameter(12, narrative.ciphertext()).setParameter(13, narrative.iv())
                .setParameter(14, narrative.wrappedKey()).setParameter(15, narrative.keyVersion())
                .setParameter(16, Timestamp.from(now)).setParameter(17, write.type().cardType())
                .setParameter(18, write.type().direction()).setParameter(19, write.groupId())
                .setParameter(20, label == null ? null : label.ciphertext()).setParameter(21, label == null ? null : label.iv())
                .setParameter(22, label == null ? null : label.wrappedKey())
                .setParameter(23, label == null ? null : label.keyVersion()).setParameter(24, write.hitCount())
                .setParameter(25, write.baseRate()).setParameter(26, write.silenceDays()).executeUpdate();
        replaceEvidence(id, write);
        return id;
    }

    @Override
    public void update(UUID userId, UUID cardId, Write write, Instant now) {
        var narrative = cipher.encrypt(JpaThinkingPatternStore.NARRATIVE_FIELD, userId, cardId, write.narrative());
        int changed = em.createNativeQuery("""
                UPDATE pattern_recognitions SET pattern_code=?3, average_confidence=?4, period_start=?5, period_end=?6,
                    timezone=?7, entry_count=?8, week_count=?9, hit_count=?10, base_rate=?11, silence_days=?12,
                    knowledge_version_id=?13, encrypted_narrative=?14, narrative_iv=?15, narrative_wrapped_key=?16,
                    narrative_key_version=?17, generated_by='TEMPLATE', model=NULL, updated_at=?18
                WHERE id=?1 AND user_id=?2 AND status='ACTIVE'
                """).setParameter(1, cardId).setParameter(2, userId).setParameter(3, write.code())
                .setParameter(4, write.averageConfidence()).setParameter(5, write.periodStart())
                .setParameter(6, write.periodEnd()).setParameter(7, write.timezone()).setParameter(8, write.entryCount())
                .setParameter(9, write.weekCount()).setParameter(10, write.hitCount()).setParameter(11, write.baseRate())
                .setParameter(12, write.silenceDays()).setParameter(13, write.knowledgeVersionId())
                .setParameter(14, narrative.ciphertext()).setParameter(15, narrative.iv())
                .setParameter(16, narrative.wrappedKey()).setParameter(17, narrative.keyVersion())
                .setParameter(18, Timestamp.from(now)).executeUpdate();
        if (changed == 1) replaceEvidence(cardId, write);
    }

    private void replaceEvidence(UUID cardId, Write write) {
        em.createNativeQuery("DELETE FROM pattern_recognition_evidence WHERE recognition_id=?1")
                .setParameter(1, cardId).executeUpdate();
        em.createNativeQuery("DELETE FROM pattern_recognition_topic_evidence WHERE recognition_id=?1")
                .setParameter(1, cardId).executeUpdate();
        // Evidence rows are inserted only for signals of the card's owner (the card row exists only if created).
        for (UUID signal : write.thoughtEvidence())
            em.createNativeQuery("""
                    INSERT INTO pattern_recognition_evidence(recognition_id,signal_id,shown_as_quote)
                    SELECT r.id, s.id, ?3 FROM pattern_recognitions r JOIN entry_pattern_signals s ON s.id=?2 AND s.user_id=r.user_id
                    WHERE r.id=?1 ON CONFLICT DO NOTHING
                    """).setParameter(1, cardId).setParameter(2, signal)
                    .setParameter(3, write.thoughtQuotes().contains(signal)).executeUpdate();
        for (UUID signal : write.topicEvidence())
            em.createNativeQuery("""
                    INSERT INTO pattern_recognition_topic_evidence(recognition_id,topic_signal_id,shown_as_quote)
                    SELECT r.id, s.id, ?3 FROM pattern_recognitions r JOIN entry_topic_signals s ON s.id=?2 AND s.user_id=r.user_id
                    WHERE r.id=?1 ON CONFLICT DO NOTHING
                    """).setParameter(1, cardId).setParameter(2, signal)
                    .setParameter(3, write.topicQuotes().contains(signal)).executeUpdate();
    }

    @Override
    public void refreshSilence(UUID userId, UUID cardId, int silenceDays, String narrative, Instant now) {
        var encrypted = cipher.encrypt(JpaThinkingPatternStore.NARRATIVE_FIELD, userId, cardId, narrative);
        em.createNativeQuery("""
                UPDATE pattern_recognitions SET silence_days=?3, encrypted_narrative=?4, narrative_iv=?5,
                    narrative_wrapped_key=?6, narrative_key_version=?7, updated_at=?8
                WHERE id=?1 AND user_id=?2 AND status='ACTIVE' AND card_type='FADED'
                """).setParameter(1, cardId).setParameter(2, userId).setParameter(3, silenceDays)
                .setParameter(4, encrypted.ciphertext()).setParameter(5, encrypted.iv())
                .setParameter(6, encrypted.wrappedKey()).setParameter(7, encrypted.keyVersion())
                .setParameter(8, Timestamp.from(now)).executeUpdate();
    }

    @Override
    public void saveProgress(UUID userId, UUID cardId, LocalDate checkedOn, JourneyCardRules.Progress progress, Instant now) {
        em.createNativeQuery("""
                INSERT INTO pattern_recognition_progress(recognition_id,user_id,checked_on,verdict,before_hits,before_total,
                    after_hits,after_total,p_value,final,updated_at)
                SELECT r.id, r.user_id, ?3, ?4, ?5, ?6, ?7, ?8, cast(?9 as numeric), ?10, ?11 FROM pattern_recognitions r
                WHERE r.id=?1 AND r.user_id=?2 AND r.plan_goal_id IS NOT NULL
                ON CONFLICT (recognition_id) DO UPDATE SET checked_on=EXCLUDED.checked_on, verdict=EXCLUDED.verdict,
                    before_hits=EXCLUDED.before_hits, before_total=EXCLUDED.before_total, after_hits=EXCLUDED.after_hits,
                    after_total=EXCLUDED.after_total, p_value=EXCLUDED.p_value, final=EXCLUDED.final,
                    updated_at=EXCLUDED.updated_at
                WHERE NOT pattern_recognition_progress.final
                """).setParameter(1, cardId).setParameter(2, userId).setParameter(3, checkedOn)
                .setParameter(4, progress.verdict()).setParameter(5, progress.beforeHits())
                .setParameter(6, progress.beforeTotal()).setParameter(7, progress.afterHits())
                .setParameter(8, progress.afterTotal()).setParameter(9, progress.pValue())
                .setParameter(10, progress.done()).setParameter(11, Timestamp.from(now)).executeUpdate();
    }

    @Override @Transactional
    public void recordUsage(UUID userId, String operation, TopicGroupingAi.Result<?> result, long latencyMs, Instant now) {
        em.createNativeQuery("""
                INSERT INTO ai_usage_records(id, job_id, analysis_id, provider, model, operation, input_tokens,
                    output_tokens, estimated_cost_usd, latency_ms, request_status, created_at, user_id)
                VALUES (?1, NULL, NULL, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                """).setParameter(1, ids.next()).setParameter(2, result.provider()).setParameter(3, result.model())
                .setParameter(4, operation).setParameter(5, Math.max(0, result.inputTokens()))
                .setParameter(6, Math.max(0, result.outputTokens())).setParameter(7, result.estimatedCostUsd())
                .setParameter(8, (int) Math.min(Integer.MAX_VALUE, Math.max(0, latencyMs)))
                .setParameter(9, result.succeeded() ? "SUCCEEDED" : "FAILED")
                .setParameter(10, Timestamp.from(now)).setParameter(11, userId).executeUpdate();
    }

    private static LocalDate date(Object value, ZoneId zone) {
        Instant instant = toInstant(value);
        return instant == null ? null : instant.atZone(zone).toLocalDate();
    }

    private static Instant toInstant(Object value) {
        return switch (value) {
            case null -> null;
            case Instant i -> i;
            case Timestamp t -> t.toInstant();
            case OffsetDateTime o -> o.toInstant();
            case ZonedDateTime z -> z.toInstant();
            default -> throw new IllegalStateException("Unexpected timestamp type " + value.getClass().getSimpleName());
        };
    }
}
