package com.mylog.journal.infrastructure.persistence;

import com.mylog.journal.application.AssetDeletionQueue;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** A queue row keeps the id of its image, so adding the same image twice leaves one row. */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaAssetDeletionQueue implements AssetDeletionQueue {
    private static final int LEASE_SECONDS = 300;
    private final EntityManager em;

    JpaAssetDeletionQueue(EntityManager em) { this.em = em; }

    @Override public void addAsset(UUID assetId, Instant now) {
        add("a.id=:asset", now).setParameter("asset", assetId).executeUpdate();
    }

    @Override public void addAllOf(UUID userId, Instant now) {
        add("a.user_id=:user", now).setParameter("user", userId).executeUpdate();
    }

    @Override public void addRemovedBefore(Instant cutoff, Instant now) {
        add("""
                (a.status='DELETED' AND a.deleted_at<:cutoff)
                OR a.journal_entry_id IN (SELECT id FROM journal_entries WHERE deleted_at<:cutoff)
                """, now).setParameter("cutoff", Timestamp.from(cutoff)).executeUpdate();
    }

    private Query add(String condition, Instant now) {
        em.flush();
        return em.createNativeQuery("""
                INSERT INTO asset_deletion_queue(id, public_id, asset_type, delivery_type, available_at, created_at)
                SELECT a.id, a.public_id, a.asset_type, a.delivery_type, :now, :now FROM journal_assets a WHERE\s"""
                + condition + " ON CONFLICT (id) DO NOTHING").setParameter("now", Timestamp.from(now));
    }

    @Override public Optional<Work> claim(Instant now) {
        @SuppressWarnings("unchecked") List<Object[]> rows = em.createNativeQuery("""
                UPDATE asset_deletion_queue SET attempt=attempt+1, lease_expires_at=:lease WHERE id=(
                    SELECT id FROM asset_deletion_queue
                    WHERE available_at<=:now AND (lease_expires_at IS NULL OR lease_expires_at<:now)
                    ORDER BY available_at LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING id, public_id, asset_type, delivery_type, attempt
                """).setParameter("now", Timestamp.from(now))
                .setParameter("lease", Timestamp.from(now.plusSeconds(LEASE_SECONDS))).getResultList();
        return rows.stream().findFirst().map(row -> new Work((UUID) row[0], (String) row[1], (String) row[2],
                (String) row[3], ((Number) row[4]).intValue()));
    }

    // The attempt number is the claim: a worker whose lease ran out must not touch the next worker's row.
    @Override public void done(Work work) {
        em.createNativeQuery("DELETE FROM asset_deletion_queue WHERE id=:id AND attempt=:attempt")
                .setParameter("id", work.id()).setParameter("attempt", work.attempt()).executeUpdate();
    }

    @Override public void retry(Work work, Instant at) {
        em.createNativeQuery("""
                UPDATE asset_deletion_queue SET available_at=:at, lease_expires_at=NULL, last_error_code='STORAGE_FAILED'
                WHERE id=:id AND attempt=:attempt
                """).setParameter("at", Timestamp.from(at)).setParameter("id", work.id())
                .setParameter("attempt", work.attempt()).executeUpdate();
    }
}
