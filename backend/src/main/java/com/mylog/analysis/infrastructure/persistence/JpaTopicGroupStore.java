package com.mylog.analysis.infrastructure.persistence;

import com.mylog.analysis.application.TopicGroupStore;
import com.mylog.analysis.application.TopicGroupingAi;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Native SQL over V25. Every statement is scoped by owner; names, subjects and quotes are decrypted only in memory.
 * Only topics of readable entries (saved, not deleted, risk NORMAL/LOW) are loaded.
 */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaTopicGroupStore implements TopicGroupStore {
    static final String NAME_FIELD = "topic_groups.name";
    static final String OLD_NAME_FIELD = "topic_group_events.old_name";
    private static final String READABLE = "j.deleted_at IS NULL AND j.entry_status='SAVED' AND j.risk_level IN ('NORMAL','LOW')";

    private final EntityManager em;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;

    JpaTopicGroupStore(EntityManager em, SensitiveDataCipher cipher, IdGenerator ids) {
        this.em = em; this.cipher = cipher; this.ids = ids;
    }

    @Override @Transactional(readOnly = true)
    public State load(UUID userId) {
        @SuppressWarnings("unchecked")
        List<Object[]> groupRows = em.createNativeQuery("""
                SELECT id, encrypted_name, name_iv, name_wrapped_key, name_key_version, status, merged_into_id
                FROM topic_groups WHERE user_id=?1 ORDER BY created_at, id
                """).setParameter(1, userId).getResultList();
        List<Group> groups = new ArrayList<>(groupRows.size());
        for (Object[] row : groupRows)
            groups.add(new Group((UUID) row[0], decrypt(NAME_FIELD, userId, (UUID) row[0], row, 1),
                    (String) row[5], (UUID) row[6]));

        @SuppressWarnings("unchecked")
        List<Object[]> memberRows = em.createNativeQuery("""
                SELECT s.id, s.journal_entry_id, j.local_date,
                    s.encrypted_subject, s.subject_iv, s.subject_wrapped_key, s.subject_key_version,
                    s.encrypted_quote, s.quote_iv, s.quote_wrapped_key, s.quote_key_version,
                    s.group_id, s.embedding::text
                FROM entry_topic_signals s JOIN journal_entries j ON j.id=s.journal_entry_id AND j.user_id=s.user_id
                WHERE s.user_id=?1 AND %s
                ORDER BY j.local_date, s.id
                """.formatted(READABLE)).setParameter(1, userId).getResultList();
        List<Member> members = new ArrayList<>(memberRows.size());
        for (Object[] row : memberRows) {
            UUID id = (UUID) row[0];
            String subject = decrypt(JpaPatternSignalStore.TOPIC_SUBJECT_FIELD, userId, id, row, 3);
            String quote = row[7] == null ? null : decrypt(JpaPatternSignalStore.TOPIC_QUOTE_FIELD, userId, id, row, 7);
            members.add(new Member(id, (UUID) row[1], (LocalDate) row[2], subject, quote, (UUID) row[11],
                    parseVector((String) row[12])));
        }
        return new State(groups, members);
    }

    @Override @Transactional
    public void apply(UUID userId, Changes changes, Instant now) {
        Timestamp at = Timestamp.from(now);
        for (NewGroup group : changes.newGroups()) {
            var name = cipher.encrypt(NAME_FIELD, userId, group.id(), group.name());
            em.createNativeQuery("""
                    INSERT INTO topic_groups(id,user_id,encrypted_name,name_iv,name_wrapped_key,name_key_version,status,
                        created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,'ACTIVE',?7,?7)
                    """).setParameter(1, group.id()).setParameter(2, userId).setParameter(3, name.ciphertext())
                    .setParameter(4, name.iv()).setParameter(5, name.wrappedKey()).setParameter(6, name.keyVersion())
                    .setParameter(7, at).executeUpdate();
        }
        for (Assign assign : changes.assignments())
            em.createNativeQuery("""
                    UPDATE entry_topic_signals SET group_id=?3, origin_group_id=COALESCE(origin_group_id, ?3)
                    WHERE id=?1 AND user_id=?2 AND group_id IS NULL
                        AND EXISTS (SELECT 1 FROM topic_groups g WHERE g.id=?3 AND g.user_id=?2 AND g.status='ACTIVE')
                    """).setParameter(1, assign.signalId()).setParameter(2, userId).setParameter(3, assign.groupId())
                    .executeUpdate();
        for (Embedding embedding : changes.embeddings())
            em.createNativeQuery("UPDATE entry_topic_signals SET embedding=cast(?3 as vector) WHERE id=?1 AND user_id=?2")
                    .setParameter(1, embedding.signalId()).setParameter(2, userId)
                    .setParameter(3, vectorLiteral(embedding.vector())).executeUpdate();
        for (MergeGroups merge : changes.merges()) {
            int moved = em.createNativeQuery("""
                    UPDATE topic_groups SET status='MERGED', merged_into_id=?3, merged_at=?4, updated_at=?4
                    WHERE id=?1 AND user_id=?2 AND status='ACTIVE'
                        AND EXISTS (SELECT 1 FROM topic_groups t WHERE t.id=?3 AND t.user_id=?2 AND t.status='ACTIVE')
                    """).setParameter(1, merge.sourceId()).setParameter(2, userId).setParameter(3, merge.targetId())
                    .setParameter(4, at).executeUpdate();
            if (moved != 1) continue;
            em.createNativeQuery("UPDATE entry_topic_signals SET group_id=?3 WHERE user_id=?2 AND group_id=?1")
                    .setParameter(1, merge.sourceId()).setParameter(2, userId).setParameter(3, merge.targetId())
                    .executeUpdate();
            event(userId, merge.sourceId(), "MERGE", merge.targetId(), null, changes.effectiveOn(), at);
        }
        for (Rename rename : changes.renames()) {
            var name = cipher.encrypt(NAME_FIELD, userId, rename.groupId(), rename.newName());
            int renamed = em.createNativeQuery("""
                    UPDATE topic_groups SET encrypted_name=?3, name_iv=?4, name_wrapped_key=?5, name_key_version=?6,
                        updated_at=?7 WHERE id=?1 AND user_id=?2 AND status='ACTIVE'
                    """).setParameter(1, rename.groupId()).setParameter(2, userId).setParameter(3, name.ciphertext())
                    .setParameter(4, name.iv()).setParameter(5, name.wrappedKey()).setParameter(6, name.keyVersion())
                    .setParameter(7, at).executeUpdate();
            if (renamed == 1) event(userId, rename.groupId(), "RENAME", null, rename.oldName(), changes.effectiveOn(), at);
        }
    }

    private void event(UUID userId, UUID groupId, String type, UUID targetId, String oldName, LocalDate on, Timestamp at) {
        UUID id = ids.next();
        var old = oldName == null ? null : cipher.encrypt(OLD_NAME_FIELD, userId, id, oldName);
        em.createNativeQuery("""
                INSERT INTO topic_group_events(id,user_id,group_id,event_type,target_group_id,effective_on,
                    encrypted_old_name,old_name_iv,old_name_wrapped_key,old_name_key_version,created_at)
                VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
                """).setParameter(1, id).setParameter(2, userId).setParameter(3, groupId).setParameter(4, type)
                .setParameter(5, targetId).setParameter(6, on)
                .setParameter(7, old == null ? null : old.ciphertext()).setParameter(8, old == null ? null : old.iv())
                .setParameter(9, old == null ? null : old.wrappedKey())
                .setParameter(10, old == null ? null : old.keyVersion()).setParameter(11, at).executeUpdate();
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

    private String decrypt(String field, UUID userId, UUID rowId, Object[] row, int from) {
        return cipher.decrypt(field, userId, rowId, new SensitiveDataCipher.Encrypted((byte[]) row[from],
                (byte[]) row[from + 1], (byte[]) row[from + 2], (String) row[from + 3]));
    }

    static String vectorLiteral(float[] vector) {
        StringBuilder out = new StringBuilder("[");
        for (int i = 0; i < vector.length; i++) {
            if (i > 0) out.append(',');
            out.append(vector[i]);
        }
        return out.append(']').toString();
    }

    static float[] parseVector(String text) {
        if (text == null || text.length() < 2) return null;
        String[] parts = text.substring(1, text.length() - 1).split(",");
        float[] out = new float[parts.length];
        for (int i = 0; i < parts.length; i++) out[i] = Float.parseFloat(parts[i].strip());
        return out;
    }
}
