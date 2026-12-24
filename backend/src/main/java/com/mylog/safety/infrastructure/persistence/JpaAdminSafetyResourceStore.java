package com.mylog.safety.infrastructure.persistence;

import com.mylog.platform.id.IdGenerator;
import com.mylog.safety.application.AdminSafetyResourceStore;
import com.mylog.safety.infrastructure.persistence.entity.SafetyResource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaAdminSafetyResourceStore implements AdminSafetyResourceStore {
    private final EntityManager entityManager;
    private final IdGenerator ids;

    JpaAdminSafetyResourceStore(EntityManager entityManager, IdGenerator ids) {
        this.entityManager = entityManager; this.ids = ids;
    }

    @Override public List<Resource> list(String status) {
        return entityManager.createQuery("""
                select r from SafetyResource r where :status is null or r.status=:status
                order by r.updatedAt desc, r.id desc
                """, SafetyResource.class).setParameter("status", status).getResultList().stream()
                .map(JpaAdminSafetyResourceStore::resource).toList();
    }

    @Override public Optional<Resource> locked(UUID id) {
        return Optional.ofNullable(entityManager.find(SafetyResource.class, id, LockModeType.PESSIMISTIC_WRITE))
                .map(JpaAdminSafetyResourceStore::resource);
    }

    @Override public boolean hasPendingReplacement(UUID id) {
        return entityManager.createQuery(
                        "select count(r) from SafetyResource r where r.replacesId=:id and r.status='DRAFT'", Long.class)
                .setParameter("id", id).getSingleResult() > 0;
    }

    @Override public void add(Resource resource, UUID createdBy) {
        SafetyResource row = new SafetyResource();
        row.id = resource.id(); row.locale = resource.locale(); row.countryCode = resource.countryCode();
        row.version = resource.version(); row.replacesId = resource.replacesId(); row.createdBy = createdBy;
        row.createdAt = resource.createdAt();
        copy(row, resource);
        entityManager.persist(row);
    }

    @Override public void update(Resource resource) {
        copy(entityManager.find(SafetyResource.class, resource.id()), resource);
    }

    @Override public void approve(Resource resource, UUID approvedBy) {
        update(resource);
        entityManager.find(SafetyResource.class, resource.id()).approvedBy = approvedBy;
    }

    @Override public void audit(UUID actor, String action, UUID resourceId, String reasonCode, Instant now) {
        entityManager.createNativeQuery("""
                insert into audit_logs(id,actor_user_id,actor_type,action,target_type,target_id,reason_code,occurred_at)
                values (:id,:actor,'ADMIN',:action,'SAFETY_RESOURCE',:target,:reason,:now)
                """).setParameter("id", ids.next()).setParameter("actor", actor).setParameter("action", action)
                .setParameter("target", resourceId).setParameter("reason", reasonCode).setParameter("now", now)
                .executeUpdate();
    }

    private static void copy(SafetyResource row, Resource resource) {
        Content content = resource.content();
        row.resourceType = content.resourceType(); row.name = content.name(); row.contactValue = content.contactValue();
        row.description = content.description(); row.sourceUrl = content.sourceUrl();
        row.status = resource.status(); row.verifiedAt = resource.verifiedAt(); row.updatedAt = resource.updatedAt();
    }

    private static Resource resource(SafetyResource r) {
        return new Resource(r.id, new Content(r.resourceType, r.name, r.contactValue, r.description, r.sourceUrl),
                r.locale, r.countryCode, r.status, r.version, r.replacesId, r.verifiedAt, r.createdAt, r.updatedAt);
    }
}
