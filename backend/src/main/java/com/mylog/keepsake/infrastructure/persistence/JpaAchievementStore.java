package com.mylog.keepsake.infrastructure.persistence;

import com.mylog.keepsake.application.AchievementStore;
import com.mylog.keepsake.infrastructure.persistence.entity.KeepsakeSettings;
import com.mylog.keepsake.infrastructure.persistence.entity.UserAchievement;
import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaAchievementStore implements AchievementStore {
    private final EntityManager em;

    JpaAchievementStore(EntityManager em) { this.em = em; }

    @Override public boolean record(UUID userId, String code, LocalDate earnedOn, Instant at) {
        return em.createNativeQuery("""
                INSERT INTO user_achievements(user_id,code,earned_on,created_at) VALUES (:user,:code,:day,:at)
                ON CONFLICT (user_id,code) DO NOTHING
                """).setParameter("user", userId).setParameter("code", code).setParameter("day", earnedOn)
                .setParameter("at", at).executeUpdate() == 1;
    }

    @Override public List<Earned> list(UUID userId) {
        return em.createQuery("select a from UserAchievement a where a.userId=:user order by a.earnedOn desc, a.code",
                UserAchievement.class).setParameter("user", userId).getResultList().stream()
                .map(row -> new Earned(row.code, row.earnedOn)).toList();
    }

    @Override public Motivation motivation(UUID userId) {
        KeepsakeSettings row = em.find(KeepsakeSettings.class, userId);
        if (row == null) return new Motivation(null, 0);
        return new Motivation(row.encryptedMotivation == null ? null : new Encrypted(row.encryptedMotivation,
                row.motivationIv, row.motivationWrappedKey, row.motivationKeyVersion), row.motivationVersion);
    }

    @Override public boolean saveMotivation(UUID userId, Encrypted text, long expectedVersion, Instant at) {
        em.createNativeQuery("""
                INSERT INTO keepsake_settings(user_id,letter_due_card,updated_at) VALUES (:user,TRUE,:at)
                ON CONFLICT (user_id) DO NOTHING
                """).setParameter("user", userId).setParameter("at", at).executeUpdate();
        int changed = em.createQuery("""
                update KeepsakeSettings s set s.encryptedMotivation=:text, s.motivationIv=:iv, s.motivationWrappedKey=:key,
                    s.motivationKeyVersion=:keyVersion, s.motivationVersion=s.motivationVersion+1, s.updatedAt=:at
                where s.userId=:user and s.motivationVersion=:expected
                """).setParameter("text", text == null ? null : text.ciphertext()).setParameter("iv", text == null ? null : text.iv())
                .setParameter("key", text == null ? null : text.wrappedKey())
                .setParameter("keyVersion", text == null ? null : text.keyVersion())
                .setParameter("at", at).setParameter("user", userId).setParameter("expected", expectedVersion).executeUpdate();
        em.clear();
        return changed == 1;
    }
}
