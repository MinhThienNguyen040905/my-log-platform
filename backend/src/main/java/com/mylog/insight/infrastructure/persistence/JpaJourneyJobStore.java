package com.mylog.insight.infrastructure.persistence;

import com.mylog.insight.application.JourneyJobStore;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/** Native SQL over {@code ai_jobs} for {@code JOURNEY_NIGHTLY}; each method is its own transaction. */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaJourneyJobStore implements JourneyJobStore {
    static final int MAX_ATTEMPTS = 3;
    static final int LEASE_SECONDS = 900;

    private final EntityManager em;
    private final IdGenerator ids;

    JpaJourneyJobStore(EntityManager em, IdGenerator ids) {
        this.em = em; this.ids = ids;
    }

    @Override @Transactional(readOnly = true)
    public Optional<Instant> lastQueued(UUID userId) {
        Object value = em.createNativeQuery("SELECT max(created_at) FROM ai_jobs WHERE job_type=?1 AND user_id=?2")
                .setParameter(1, JOB_TYPE).setParameter(2, userId).getSingleResult();
        return Optional.ofNullable(instant(value));
    }

    @Override @Transactional(readOnly = true)
    public boolean entriesChangedSince(UUID userId, Instant since) {
        return (Boolean) em.createNativeQuery("""
                SELECT EXISTS (SELECT 1 FROM journal_entries WHERE user_id=?1
                    AND (cast(?2 as timestamptz) IS NULL OR updated_at>cast(?2 as timestamptz)
                        OR deleted_at>cast(?2 as timestamptz)))
                """).setParameter(1, userId).setParameter(2, since == null ? null : Timestamp.from(since))
                .getSingleResult();
    }

    @Override @Transactional(readOnly = true)
    public boolean hasLiveCards(UUID userId) {
        return (Boolean) em.createNativeQuery(
                        "SELECT EXISTS (SELECT 1 FROM pattern_recognitions WHERE user_id=?1 AND status='ACTIVE')")
                .setParameter(1, userId).getSingleResult();
    }

    @Override @Transactional
    public boolean enqueue(UUID userId, LocalDate date, Instant now) {
        return em.createNativeQuery("""
                INSERT INTO ai_jobs(id,job_type,aggregate_type,aggregate_id,user_id,status,priority,attempt,max_attempts,
                    available_at,idempotency_key,payload,payload_version,created_at)
                VALUES (?1,?2,'USER',?3,?3,'PENDING',200,0,?4,?5,?6,jsonb_build_object('date',?7),1,?5)
                ON CONFLICT (idempotency_key) DO NOTHING
                """).setParameter(1, ids.next()).setParameter(2, JOB_TYPE).setParameter(3, userId)
                .setParameter(4, MAX_ATTEMPTS).setParameter(5, Timestamp.from(now))
                .setParameter(6, "journey:" + userId + ":" + date).setParameter(7, date.toString())
                .executeUpdate() == 1;
    }

    @Override @Transactional
    public Optional<Claimed> claim(String workerId, Instant now) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                SELECT id, user_id, payload->>'date', created_at FROM ai_jobs WHERE job_type=?1 AND (
                    (status IN ('PENDING','RETRY_WAIT') AND available_at<=?2)
                    OR (status='PROCESSING' AND lease_expires_at<?2))
                ORDER BY priority, available_at, created_at FOR UPDATE SKIP LOCKED LIMIT 1
                """).setParameter(1, JOB_TYPE).setParameter(2, Timestamp.from(now)).getResultList();
        if (rows.isEmpty()) return Optional.empty();
        Object[] row = rows.getFirst();
        em.createNativeQuery("""
                UPDATE ai_jobs SET status='PROCESSING', attempt=attempt+1, started_at=coalesce(started_at,?2),
                    locked_at=?2, locked_by=?3, lease_expires_at=?4 WHERE id=?1
                """).setParameter(1, row[0]).setParameter(2, Timestamp.from(now)).setParameter(3, workerId)
                .setParameter(4, Timestamp.from(now.plusSeconds(LEASE_SECONDS))).executeUpdate();
        return Optional.of(new Claimed((UUID) row[0], (UUID) row[1], LocalDate.parse((String) row[2]), instant(row[3])));
    }

    @Override @Transactional
    public void complete(UUID jobId, String workerId, String errorCode, Instant now) {
        em.createNativeQuery("""
                UPDATE ai_jobs SET status=CASE WHEN cast(?3 as varchar) IS NULL THEN 'SUCCEEDED' ELSE 'FAILED' END,
                    last_error_code=cast(?3 as varchar), finished_at=?4, locked_at=NULL, locked_by=NULL, lease_expires_at=NULL
                WHERE id=?1 AND locked_by=?2 AND status='PROCESSING'
                """).setParameter(1, jobId).setParameter(2, workerId).setParameter(3, errorCode)
                .setParameter(4, Timestamp.from(now)).executeUpdate();
    }

    @Override @Transactional
    public void fail(UUID jobId, String workerId, Instant now) {
        Object attempt = em.createNativeQuery("SELECT attempt FROM ai_jobs WHERE id=?1").setParameter(1, jobId)
                .getSingleResult();
        long delay = Math.min(3600, 60L << Math.min(((Number) attempt).intValue(), 5));
        Instant retryAt = now.plusSeconds(delay + ThreadLocalRandom.current().nextLong(delay / 4 + 1));
        em.createNativeQuery("""
                UPDATE ai_jobs SET status=CASE WHEN attempt>=max_attempts THEN 'DEAD' ELSE 'RETRY_WAIT' END,
                    last_error_code='JOB_FAILED', last_error_summary=NULL, available_at=?3,
                    finished_at=CASE WHEN attempt>=max_attempts THEN cast(?4 as timestamptz) ELSE NULL END,
                    locked_at=NULL, locked_by=NULL, lease_expires_at=NULL
                WHERE id=?1 AND locked_by=?2 AND status='PROCESSING'
                """).setParameter(1, jobId).setParameter(2, workerId).setParameter(3, Timestamp.from(retryAt))
                .setParameter(4, Timestamp.from(now)).executeUpdate();
    }

    private static Instant instant(Object value) {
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
