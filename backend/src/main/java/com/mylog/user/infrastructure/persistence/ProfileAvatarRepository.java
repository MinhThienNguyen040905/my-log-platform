package com.mylog.user.infrastructure.persistence;

import com.mylog.user.application.ProfileAvatarAssetStore;
import com.mylog.user.infrastructure.persistence.entity.ProfileAvatarAsset;
import com.mylog.platform.web.ConflictException;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class ProfileAvatarRepository implements ProfileAvatarAssetStore {
    private final EntityManager em;
    ProfileAvatarRepository(EntityManager em) { this.em = em; }

    private boolean lockActiveOwner(UUID owner) {
        return !em.createNativeQuery("SELECT id FROM users WHERE id=?1 AND status='ACTIVE' FOR UPDATE", UUID.class)
                .setParameter(1, owner).getResultList().isEmpty();
    }
    @Override public void stage(UUID id, UUID owner, String publicId, Instant now, Instant expiresAt) {
        if (!lockActiveOwner(owner)) throw new ConflictException("Account is no longer active.");
        var asset = new ProfileAvatarAsset();
        asset.id=id; asset.userId=owner; asset.publicId=publicId; asset.state="UPLOADING";
        asset.availableAt=expiresAt; asset.createdAt=now; asset.updatedAt=now;
        em.persist(asset);
    }
    @Override public boolean activate(UUID owner, UUID id, Instant now) {
        if (!lockActiveOwner(owner)) return false;
        return em.createQuery("update ProfileAvatarAsset a set a.state='ACTIVE', a.updatedAt=:now "
                        + "where a.id=:id and a.userId=:owner and a.state='UPLOADING'")
                .setParameter("now", now).setParameter("id", id).setParameter("owner", owner).executeUpdate()==1;
    }
    @Override public Optional<Asset> findOwnedActive(UUID owner, UUID id) {
        return em.createQuery("select a from ProfileAvatarAsset a where a.id=:id and a.userId=:owner and a.state='ACTIVE'",
                        ProfileAvatarAsset.class).setParameter("id", id).setParameter("owner", owner)
                .getResultStream().findFirst().map(this::view);
    }
    @Override public void queueDelete(UUID owner, UUID id, Instant availableAt) {
        em.createQuery("update ProfileAvatarAsset a set a.state='DELETE_PENDING', a.availableAt=:due "
                        + "where a.id=:id and a.userId=:owner and a.state in ('ACTIVE','UPLOADING')")
                .setParameter("due", availableAt).setParameter("id", id).setParameter("owner", owner).executeUpdate();
    }
    @Override public Optional<Asset> claim(Instant now) {
        var rows = em.createNativeQuery("""
                SELECT * FROM profile_avatar_assets
                WHERE available_at<=?1 AND (state<>'ACTIVE' OR user_id IS NULL)
                ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1
                """, ProfileAvatarAsset.class).setParameter(1, now).getResultList();
        if (rows.isEmpty()) return Optional.empty();
        var asset = (ProfileAvatarAsset) rows.getFirst();
        asset.state="DELETING"; asset.attempts++; asset.availableAt=now.plusSeconds(300); asset.updatedAt=now;
        return Optional.of(view(asset));
    }
    @Override public void complete(UUID id, int attempt) {
        em.createQuery("delete from ProfileAvatarAsset a where a.id=:id and a.state='DELETING' and a.attempts=:attempt")
                .setParameter("id",id).setParameter("attempt",attempt).executeUpdate();
    }
    @Override public void retry(UUID id, int attempt, Instant due) {
        em.createQuery("update ProfileAvatarAsset a set a.state='DELETE_PENDING', a.availableAt=:due "
                        + "where a.id=:id and a.state='DELETING' and a.attempts=:attempt")
                .setParameter("id",id).setParameter("attempt",attempt).setParameter("due",due).executeUpdate();
    }
    @Override public List<Asset> listOwned(UUID owner) {
        return em.createQuery("select a from ProfileAvatarAsset a where a.userId=:owner", ProfileAvatarAsset.class)
                .setParameter("owner",owner).getResultStream().map(this::view).toList();
    }
    @Override public void removeOwned(UUID owner, UUID id) {
        em.createQuery("delete from ProfileAvatarAsset a where a.id=:id and a.userId=:owner")
                .setParameter("id",id).setParameter("owner",owner).executeUpdate();
    }
    private Asset view(ProfileAvatarAsset a) { return new Asset(a.id,a.userId,a.publicId,a.state,a.attempts,a.availableAt); }
}
