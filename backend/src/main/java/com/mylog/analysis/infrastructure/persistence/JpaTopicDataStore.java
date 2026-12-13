package com.mylog.analysis.infrastructure.persistence;

import com.mylog.analysis.application.TopicDataStore;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Native SQL over V25. Every statement is scoped by owner. */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaTopicDataStore implements TopicDataStore {
    private final EntityManager em;

    JpaTopicDataStore(EntityManager em) { this.em = em; }

    @Override @Transactional
    public Purged purge(UUID userId) {
        // Signals first (their card evidence cascades), then groups (events and FADED checks cascade; cards keep
        // their row with topic_group_id set to null).
        int signals = em.createNativeQuery("DELETE FROM entry_topic_signals WHERE user_id=?1")
                .setParameter(1, userId).executeUpdate();
        int groups = em.createNativeQuery("DELETE FROM topic_groups WHERE user_id=?1")
                .setParameter(1, userId).executeUpdate();
        em.createNativeQuery("UPDATE entry_pattern_extractions SET topics_stored=false WHERE user_id=?1 AND topics_stored")
                .setParameter(1, userId).executeUpdate();
        return new Purged(signals, groups);
    }

    @Override @Transactional(readOnly = true)
    public boolean hasTopicData(UUID userId) {
        return (Boolean) em.createNativeQuery("""
                SELECT EXISTS (SELECT 1 FROM entry_topic_signals WHERE user_id=?1)
                    OR EXISTS (SELECT 1 FROM topic_groups WHERE user_id=?1)
                    OR EXISTS (SELECT 1 FROM entry_pattern_extractions WHERE user_id=?1 AND topics_stored)
                """).setParameter(1, userId).getSingleResult();
    }
}
