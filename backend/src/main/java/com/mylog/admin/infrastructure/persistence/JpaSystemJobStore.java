package com.mylog.admin.infrastructure.persistence;

import com.mylog.admin.application.SystemJobStore;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** Native PostgreSQL: one view over five job tables. Never selects files, payloads or report text. */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaSystemJobStore implements SystemJobStore {
    /**
     * Maps each table's own status to {@link State}. An export stops for good after 3 attempts, a report or outbox event
     * when DEAD; deletions of accounts and image files always retry, so they count as stuck after enough attempts. Published outbox events
     * are left out: there is one or more per saved entry.
     */
    private static final String JOBS = """
            WITH raw AS (
                SELECT id, 'EXPORT' AS type, user_id, attempt, last_error_code, created_at,
                    CASE WHEN status='PROCESSING' THEN lease_expires_at ELSE available_at END AS due_at,
                    CASE status WHEN 'PENDING' THEN 'WAITING' WHEN 'PROCESSING' THEN 'RUNNING'
                        WHEN 'FAILED' THEN CASE WHEN attempt<3 THEN 'RETRYING' ELSE 'FAILED' END ELSE 'DONE' END AS state
                FROM export_requests
                UNION ALL
                SELECT id, 'REPORT', user_id, attempt, last_error_code, created_at,
                    CASE WHEN status='PROCESSING' THEN lease_expires_at ELSE available_at END,
                    CASE status WHEN 'PENDING' THEN 'WAITING' WHEN 'PROCESSING' THEN 'RUNNING'
                        WHEN 'FAILED' THEN 'RETRYING' WHEN 'DEAD' THEN 'FAILED' ELSE 'DONE' END
                FROM reports
                UNION ALL
                SELECT id, 'DELETION', user_id, attempt, last_error_code, requested_at,
                    CASE WHEN status='PROCESSING' THEN lease_expires_at ELSE scheduled_for END,
                    CASE status WHEN 'GRACE_PERIOD' THEN 'SCHEDULED' WHEN 'PROCESSING' THEN 'RUNNING'
                        WHEN 'FAILED' THEN 'RETRYING' WHEN 'CANCELLED' THEN 'CANCELLED' ELSE 'DONE' END
                FROM deletion_requests
                UNION ALL
                SELECT id, 'OUTBOX', NULL, attempt, last_error_code, created_at,
                    CASE WHEN status='PROCESSING' THEN lease_expires_at ELSE available_at END,
                    CASE status WHEN 'PENDING' THEN 'WAITING' WHEN 'PROCESSING' THEN 'RUNNING'
                        WHEN 'FAILED' THEN 'RETRYING' ELSE 'FAILED' END
                FROM outbox_events WHERE status<>'PUBLISHED'
                UNION ALL
                SELECT id, 'ASSET_FILE', NULL, attempt, last_error_code, created_at, COALESCE(lease_expires_at, available_at),
                    CASE WHEN lease_expires_at IS NOT NULL THEN 'RUNNING' WHEN attempt=0 THEN 'WAITING' ELSE 'RETRYING' END
                FROM asset_deletion_queue),
            jobs AS (
                SELECT id, type, user_id, attempt, last_error_code, created_at, due_at,
                    CASE WHEN state IN ('SCHEDULED','WAITING','RUNNING','RETRYING') AND due_at<:overdue THEN 'STUCK'
                        WHEN type IN ('DELETION','ASSET_FILE') AND state='RETRYING' AND attempt>=:stuckAttempts THEN 'STUCK'
                        ELSE state END AS state
                FROM raw)
            """;
    private static final String ATTENTION = "(state='STUCK' OR (state='FAILED' AND due_at>=:failedSince))";
    private final EntityManager em;
    JpaSystemJobStore(EntityManager em) { this.em = em; }

    @Override public List<Job> list(Type type, State state, boolean attentionOnly, UUID beforeId, int limit, Limits limits) {
        var sql = new StringBuilder(JOBS).append("""
                SELECT id, type, user_id, state, attempt, last_error_code, created_at,
                    CASE WHEN state IN ('SCHEDULED','WAITING','RETRYING') THEN due_at END
                FROM jobs WHERE true
                """);
        if (type != null) sql.append(" AND type=:type");
        if (state != null) sql.append(" AND state=:state");
        if (attentionOnly) sql.append(" AND ").append(ATTENTION);
        if (beforeId != null) sql.append(" AND id<:before");
        Query query = bind(em.createNativeQuery(sql.append(" ORDER BY id DESC").toString()), limits).setMaxResults(limit);
        if (type != null) query.setParameter("type", type.name());
        if (state != null) query.setParameter("state", state.name());
        if (attentionOnly) query.setParameter("failedSince", Timestamp.from(limits.failedSince()));
        if (beforeId != null) query.setParameter("before", beforeId);
        @SuppressWarnings("unchecked") List<Object[]> rows = query.getResultList();
        return rows.stream().map(row -> new Job((UUID) row[0], Type.valueOf((String) row[1]), (UUID) row[2],
                State.valueOf((String) row[3]), ((Number) row[4]).intValue(), (String) row[5],
                instant(row[6]), instant(row[7]))).toList();
    }

    @Override public long countAttention(Limits limits) {
        return ((Number) bind(em.createNativeQuery(JOBS + "SELECT count(*) FROM jobs WHERE " + ATTENTION), limits)
                .setParameter("failedSince", Timestamp.from(limits.failedSince())).getSingleResult()).longValue();
    }

    private static Query bind(Query query, Limits limits) {
        return query.setParameter("overdue", Timestamp.from(limits.overdueBefore()))
                .setParameter("stuckAttempts", limits.stuckAttempts());
    }
    private static Instant instant(Object value) {
        return switch (value) {
            case null -> null;
            case Instant instant -> instant;
            case OffsetDateTime time -> time.toInstant();
            case Timestamp time -> time.toInstant();
            default -> throw new IllegalStateException("Unexpected timestamp type " + value.getClass());
        };
    }
}
