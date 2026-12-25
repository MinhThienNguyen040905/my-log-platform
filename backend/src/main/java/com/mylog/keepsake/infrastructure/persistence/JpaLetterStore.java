package com.mylog.keepsake.infrastructure.persistence;

import com.mylog.keepsake.application.LetterStore;
import com.mylog.keepsake.infrastructure.persistence.entity.FutureLetter;
import com.mylog.keepsake.infrastructure.persistence.entity.KeepsakeSettings;
import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;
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
class JpaLetterStore implements LetterStore {
    private final EntityManager em;

    JpaLetterStore(EntityManager em) { this.em = em; }

    @Override public void create(Letter letter) {
        FutureLetter row = new FutureLetter();
        row.id = letter.id();
        row.userId = letter.userId();
        row.openedAt = letter.openedAt();
        row.createdAt = letter.createdAt();
        copy(letter, row);
        em.persist(row);
    }

    @Override public long count(UUID userId) {
        return em.createQuery("select count(l) from FutureLetter l where l.userId=:user", Long.class)
                .setParameter("user", userId).getSingleResult();
    }

    @Override public List<Letter> list(UUID userId) {
        return em.createQuery("select l from FutureLetter l where l.userId=:user order by l.createdAt desc, l.id desc",
                FutureLetter.class).setParameter("user", userId).getResultList().stream().map(JpaLetterStore::letter).toList();
    }

    @Override public Optional<Instant> firstCreatedAt(UUID userId) {
        return Optional.ofNullable(em.createQuery("select min(l.createdAt) from FutureLetter l where l.userId=:user", Instant.class)
                .setParameter("user", userId).getSingleResult());
    }

    @Override public Optional<Letter> find(UUID userId, UUID id) {
        return em.createQuery("select l from FutureLetter l where l.userId=:user and l.id=:id", FutureLetter.class)
                .setParameter("user", userId).setParameter("id", id).getResultStream().findFirst().map(JpaLetterStore::letter);
    }

    @Override public boolean update(Letter letter, long expectedVersion) {
        // The caller's read left the row in the persistence context; drop it so the locked read sees the database.
        em.clear();
        FutureLetter row = em.createQuery("select l from FutureLetter l where l.userId=:user and l.id=:id and l.rowVersion=:expected",
                        FutureLetter.class)
                .setParameter("user", letter.userId()).setParameter("id", letter.id())
                .setParameter("expected", expectedVersion).setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream().findFirst().orElse(null);
        if (row == null) return false;
        copy(letter, row);
        em.flush();
        em.clear();
        return true;
    }

    @Override public void markOpened(UUID userId, UUID id, Instant at) {
        em.createQuery("update FutureLetter l set l.openedAt=:at where l.userId=:user and l.id=:id and l.openedAt is null")
                .setParameter("at", at).setParameter("user", userId).setParameter("id", id).executeUpdate();
        em.clear();
    }

    @Override public boolean dismissDueCard(UUID userId, UUID id) {
        return em.createQuery("update FutureLetter l set l.dueCardDismissed=true where l.userId=:user and l.id=:id")
                .setParameter("user", userId).setParameter("id", id).executeUpdate() == 1;
    }

    @Override public boolean delete(UUID userId, UUID id) {
        return em.createQuery("delete from FutureLetter l where l.userId=:user and l.id=:id")
                .setParameter("user", userId).setParameter("id", id).executeUpdate() == 1;
    }

    @Override public Optional<Boolean> dueCardEnabled(UUID userId) {
        return Optional.ofNullable(em.find(KeepsakeSettings.class, userId)).map(settings -> settings.letterDueCard);
    }

    @Override public void saveDueCardEnabled(UUID userId, boolean enabled, Instant at) {
        em.createNativeQuery("""
                INSERT INTO keepsake_settings(user_id,letter_due_card,updated_at) VALUES (:user,:enabled,:at)
                ON CONFLICT (user_id) DO UPDATE SET letter_due_card=excluded.letter_due_card, updated_at=excluded.updated_at
                """).setParameter("user", userId).setParameter("enabled", enabled).setParameter("at", at).executeUpdate();
        em.clear();
    }

    private static void copy(Letter letter, FutureLetter row) {
        Encrypted title = letter.title();
        row.encryptedTitle = title == null ? null : title.ciphertext();
        row.titleIv = title == null ? null : title.iv();
        row.titleWrappedKey = title == null ? null : title.wrappedKey();
        row.titleKeyVersion = title == null ? null : title.keyVersion();
        row.encryptedBody = letter.body().ciphertext();
        row.bodyIv = letter.body().iv();
        row.bodyWrappedKey = letter.body().wrappedKey();
        row.bodyKeyVersion = letter.body().keyVersion();
        row.openOn = letter.openOn();
        row.dueCardDismissed = letter.dueCardDismissed();
        row.updatedAt = letter.updatedAt();
        row.rowVersion = letter.version();
    }

    private static Letter letter(FutureLetter row) {
        Encrypted title = row.encryptedTitle == null ? null
                : new Encrypted(row.encryptedTitle, row.titleIv, row.titleWrappedKey, row.titleKeyVersion);
        return new Letter(row.id, row.userId, title,
                new Encrypted(row.encryptedBody, row.bodyIv, row.bodyWrappedKey, row.bodyKeyVersion),
                row.openOn, row.openedAt, row.dueCardDismissed, row.createdAt, row.updatedAt, row.rowVersion);
    }
}
