package com.mylog.safety.infrastructure.persistence;

import com.mylog.platform.id.IdGenerator;
import com.mylog.safety.application.AdminSafetyPolicyStore;
import com.mylog.safety.infrastructure.persistence.entity.SafetyPolicyVersion;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** The conditions of a policy live in {@code config}, where {@code JpaSafetyPolicyGate} reads them. */
@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaAdminSafetyPolicyStore implements AdminSafetyPolicyStore {
    private final EntityManager entityManager;
    private final IdGenerator ids;
    private final Clock clock;

    JpaAdminSafetyPolicyStore(EntityManager entityManager, IdGenerator ids, Clock clock) {
        this.entityManager = entityManager; this.ids = ids; this.clock = clock;
    }

    @Override public List<Policy> list() {
        return entityManager.createQuery("select p from SafetyPolicyVersion p order by p.createdAt desc, p.id desc",
                SafetyPolicyVersion.class).getResultStream().map(this::policy).toList();
    }

    @Override public Optional<Policy> find(UUID id) {
        return Optional.ofNullable(entityManager.find(SafetyPolicyVersion.class, id)).map(this::policy);
    }

    @Override public List<Policy> lockOpen() {
        return entityManager.createQuery(
                        "select p from SafetyPolicyVersion p where p.status in ('DRAFT','APPROVED') order by p.id",
                        SafetyPolicyVersion.class).setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultList().stream().map(this::policy).toList();
    }

    @Override public void add(Policy policy, UUID createdBy) {
        SafetyPolicyVersion row = new SafetyPolicyVersion();
        row.id = policy.id(); row.version = policy.version(); row.status = policy.status();
        row.config = Map.of("allowOrdinaryAnalysis", true, "ruleVersion", policy.ruleVersion(),
                "classifierProvider", policy.classifierProvider(), "classifierVersion", policy.classifierVersion(),
                "minConfidence", policy.minConfidence());
        row.evaluationRef = policy.evaluationRef(); row.createdBy = createdBy; row.createdAt = policy.createdAt();
        entityManager.persist(row);
    }

    @Override public void approve(UUID id, UUID approvedBy, Instant now) {
        SafetyPolicyVersion row = entityManager.find(SafetyPolicyVersion.class, id);
        row.status = "APPROVED"; row.approvedBy = approvedBy; row.approvedAt = now; row.effectiveFrom = now;
        entityManager.flush();
    }

    /** Flushed at once: the next policy may be approved only after this one left the unique index. */
    @Override public void retire(UUID id, Instant now) {
        SafetyPolicyVersion row = entityManager.find(SafetyPolicyVersion.class, id);
        if ("APPROVED".equals(row.status)) row.effectiveTo = now;
        row.status = "RETIRED"; row.retiredAt = now;
        entityManager.flush();
    }

    @Override public long waitingEntries() {
        return ((Number) entityManager.createNativeQuery("""
                SELECT count(DISTINCT j.id) FROM outbox_events o JOIN journal_entries j ON j.id=o.aggregate_id
                WHERE o.event_type='SafetyRescreenRequested' AND o.status<>'PUBLISHED'
                  AND j.deleted_at IS NULL AND j.analysis_status='BLOCKED_BY_SAFETY'
                """).getSingleResult()).longValue();
    }

    @Override public void audit(UUID actor, String action, UUID policyId, String reasonCode, Instant now) {
        entityManager.createNativeQuery("""
                insert into audit_logs(id,actor_user_id,actor_type,action,target_type,target_id,reason_code,occurred_at)
                values (:id,:actor,'ADMIN',:action,'SAFETY_POLICY',:target,:reason,:now)
                """).setParameter("id", ids.next()).setParameter("actor", actor).setParameter("action", action)
                .setParameter("target", policyId).setParameter("reason", reasonCode).setParameter("now", now)
                .executeUpdate();
    }

    private Policy policy(SafetyPolicyVersion p) {
        Instant now = clock.instant();
        boolean inForce = "APPROVED".equals(p.status) && Boolean.TRUE.equals(p.config.get("allowOrdinaryAnalysis"))
                && p.approvedAt != null && !p.approvedAt.isAfter(now)
                && p.effectiveFrom != null && !p.effectiveFrom.isAfter(now)
                && (p.effectiveTo == null || p.effectiveTo.isAfter(now));
        return new Policy(p.id, p.version, p.status, text(p, "ruleVersion"), text(p, "classifierProvider"),
                text(p, "classifierVersion"), number(p.config.get("minConfidence")), p.evaluationRef, p.approvedAt,
                p.retiredAt, p.createdAt, p.approvedBy != null, inForce);
    }
    private static String text(SafetyPolicyVersion p, String key) {
        return p.config.get(key) instanceof String value ? value : null;
    }
    private static BigDecimal number(Object value) {
        return value instanceof Number ? new BigDecimal(value.toString()) : null;
    }
}
