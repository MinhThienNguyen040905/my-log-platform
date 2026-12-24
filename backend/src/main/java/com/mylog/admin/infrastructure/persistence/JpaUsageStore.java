package com.mylog.admin.infrastructure.persistence;

import com.mylog.admin.application.UsageStore;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

/** Native PostgreSQL: atomic counters (ON CONFLICT) and aggregates over the request and AI usage tables. */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaUsageStore implements UsageStore {
    private static final String AI_COLUMNS =
            "count(*) AS ai_calls, sum(CAST(input_tokens AS bigint) + output_tokens) AS tokens, sum(estimated_cost_usd) AS cost";
    private final EntityManager em;
    private final IdGenerator ids;
    JpaUsageStore(EntityManager em, IdGenerator ids) { this.em = em; this.ids = ids; }

    @Override @Transactional
    public void addRequests(UUID userId, LocalDate date, RequestCounts counts) {
        em.createNativeQuery("""
                INSERT INTO api_usage_daily AS d (user_id, usage_date, requests, server_errors, rate_limited)
                SELECT id, :date, :requests, :errors, :limited FROM users WHERE id=:user
                ON CONFLICT (user_id, usage_date) DO UPDATE SET requests=d.requests+excluded.requests,
                    server_errors=d.server_errors+excluded.server_errors, rate_limited=d.rate_limited+excluded.rate_limited
                """).setParameter("user", userId).setParameter("date", date).setParameter("requests", counts.requests())
                .setParameter("errors", counts.serverErrors()).setParameter("limited", counts.rateLimited()).executeUpdate();
    }

    @Override public List<DailyUsage> daily(UUID userId, LocalDate from, LocalDate to) {
        String owner = userId == null ? "" : " AND user_id=:user";
        Query query = range(em.createNativeQuery("""
                WITH api AS (SELECT usage_date AS day, sum(requests) AS requests, sum(server_errors) AS errors,
                        sum(rate_limited) AS limited
                    FROM api_usage_daily WHERE usage_date BETWEEN :from AND :to%1$s GROUP BY 1),
                ai AS (SELECT CAST(created_at AT TIME ZONE 'UTC' AS date) AS day, %2$s
                    FROM ai_usage_records WHERE created_at>=:start AND created_at<:end%1$s GROUP BY 1)
                SELECT coalesce(api.day, ai.day), coalesce(requests,0), coalesce(errors,0), coalesce(limited,0),
                    coalesce(ai_calls,0), coalesce(tokens,0), coalesce(cost,0)
                FROM api FULL JOIN ai ON ai.day=api.day
                """.formatted(owner, AI_COLUMNS)), from, to)
                .setParameter("from", from).setParameter("to", to);
        if (userId != null) query.setParameter("user", userId);
        var found = new java.util.HashMap<LocalDate, Usage>();
        for (Object[] row : rows(query)) found.put(date(row[0]), usage(row, 1));
        return from.datesUntil(to.plusDays(1)).map(day -> new DailyUsage(day,
                found.getOrDefault(day, new Usage(0, 0, 0, 0, 0, BigDecimal.ZERO)))).toList();
    }

    @Override public List<OperationUsage> operations(LocalDate from, LocalDate to) {
        Query query = range(em.createNativeQuery("SELECT operation, model, " + AI_COLUMNS + """
                 FROM ai_usage_records WHERE created_at>=:start AND created_at<:end
                GROUP BY operation, model ORDER BY cost DESC, ai_calls DESC, operation, model
                """), from, to);
        return rows(query).stream().map(row -> new OperationUsage((String) row[0], (String) row[1],
                number(row[2]), number(row[3]), (BigDecimal) row[4])).toList();
    }

    @Override public List<UserUsage> topUsers(LocalDate from, LocalDate to, Sort sort, int limit) {
        String order = switch (sort) {
            case COST -> "cost DESC, tokens DESC, ai_calls DESC";
            case AI_CALLS -> "ai_calls DESC, cost DESC";
            case REQUESTS -> "requests DESC";
            case RATE_LIMITED -> "limited DESC, requests DESC";
        };
        Query query = range(em.createNativeQuery("""
                WITH api AS (SELECT user_id, sum(requests) AS requests, sum(server_errors) AS errors,
                        sum(rate_limited) AS limited
                    FROM api_usage_daily WHERE usage_date BETWEEN :from AND :to GROUP BY 1),
                ai AS (SELECT user_id, %s FROM ai_usage_records
                    WHERE created_at>=:start AND created_at<:end AND user_id IS NOT NULL GROUP BY 1),
                merged AS (SELECT coalesce(api.user_id, ai.user_id) AS user_id, coalesce(requests,0) AS requests,
                        coalesce(errors,0) AS errors, coalesce(limited,0) AS limited, coalesce(ai_calls,0) AS ai_calls,
                        coalesce(tokens,0) AS tokens, coalesce(cost,0) AS cost
                    FROM api FULL JOIN ai ON ai.user_id=api.user_id)
                SELECT u.id, u.plan_tier, u.plan_expires_at, requests, errors, limited, ai_calls, tokens, cost
                FROM merged JOIN users u ON u.id=merged.user_id AND u.deleted_at IS NULL
                ORDER BY %s, u.id
                """.formatted(AI_COLUMNS, order)), from, to)
                .setParameter("from", from).setParameter("to", to).setMaxResults(limit);
        return rows(query).stream().map(row -> new UserUsage((UUID) row[0], (String) row[1], instant(row[2]),
                usage(row, 3))).toList();
    }

    @Override public AiHealth aiHealth(Instant since) {
        // A failed journal analysis leaves no usage record, only the error code on its job.
        Object[] row = (Object[]) em.createNativeQuery("""
                SELECT (SELECT count(*) FROM ai_usage_records WHERE created_at>=:since AND request_status='FAILED')
                     + (SELECT count(*) FROM ai_jobs WHERE last_error_code='PROVIDER_UNAVAILABLE'
                            AND ((status='DEAD' AND finished_at>=:since) OR (status='RETRY_WAIT' AND available_at>=:since))),
                    (SELECT count(*) FROM ai_usage_records WHERE created_at>=:since AND request_status='SUCCEEDED')
                """).setParameter("since", Timestamp.from(since)).getSingleResult();
        return new AiHealth(number(row[0]), number(row[1]));
    }

    @Override public Queue queue(Instant now) {
        Object[] row = (Object[]) em.createNativeQuery("""
                SELECT count(*), min(available_at) FROM ai_jobs
                WHERE status IN ('PENDING','RETRY_WAIT') AND available_at<=:now
                """).setParameter("now", Timestamp.from(now)).getSingleResult();
        return new Queue(number(row[0]), instant(row[1]));
    }

    @Override public void auditRead(UUID actor, UUID target, Instant now) {
        em.createNativeQuery("""
                INSERT INTO audit_logs(id,actor_user_id,actor_type,action,target_type,target_id,occurred_at)
                VALUES (:id,:actor,'ADMIN','USER_USAGE_READ','USER',:target,:now)
                """).setParameter("id", ids.next()).setParameter("actor", actor).setParameter("target", target)
                .setParameter("now", Timestamp.from(now)).executeUpdate();
    }

    @Override public void purgeBefore(LocalDate date) {
        em.createNativeQuery("DELETE FROM api_usage_daily WHERE usage_date<:date").setParameter("date", date).executeUpdate();
        em.createNativeQuery("DELETE FROM ai_usage_records WHERE created_at<:start")
                .setParameter("start", start(date)).executeUpdate();
    }

    private static Query range(Query query, LocalDate from, LocalDate to) {
        return query.setParameter("start", start(from)).setParameter("end", start(to.plusDays(1)));
    }
    private static Timestamp start(LocalDate day) { return Timestamp.from(day.atStartOfDay(ZoneOffset.UTC).toInstant()); }
    @SuppressWarnings("unchecked")
    private static List<Object[]> rows(Query query) { return query.getResultList(); }
    private static Usage usage(Object[] row, int at) {
        return new Usage(number(row[at]), number(row[at + 1]), number(row[at + 2]), number(row[at + 3]),
                number(row[at + 4]), (BigDecimal) row[at + 5]);
    }
    private static long number(Object value) { return ((Number) value).longValue(); }
    private static LocalDate date(Object value) {
        return value instanceof java.sql.Date date ? date.toLocalDate() : (LocalDate) value;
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
