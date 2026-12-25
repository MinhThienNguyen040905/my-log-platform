package com.mylog.keepsake.infrastructure.persistence;

import com.mylog.keepsake.application.WinStore;
import com.mylog.keepsake.infrastructure.persistence.entity.SmallWin;
import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaWinStore implements WinStore {
    private final EntityManager em;

    JpaWinStore(EntityManager em) { this.em = em; }

    @Override public void create(Win win) {
        SmallWin row = new SmallWin();
        row.id = win.id();
        row.userId = win.userId();
        row.encryptedText = win.text().ciphertext();
        row.textIv = win.text().iv();
        row.textWrappedKey = win.text().wrappedKey();
        row.textKeyVersion = win.text().keyVersion();
        row.occurredOn = win.occurredOn();
        row.journalEntryId = win.journalEntryId();
        row.createdAt = win.createdAt();
        row.updatedAt = win.updatedAt();
        row.rowVersion = win.version();
        row.source = win.sourceVersion() == null ? "USER" : "JOURNAL";
        row.sourceVersion = win.sourceVersion();
        em.persist(row);
    }

    @Override public long count(UUID userId) {
        return em.createQuery("select count(w) from SmallWin w where w.userId=:user", Long.class)
                .setParameter("user", userId).getSingleResult();
    }

    @Override public List<Win> list(UUID userId, LocalDate afterDay, UUID afterId, int limit) {
        String after = afterDay == null ? "" : " AND (w.occurred_on<:day OR (w.occurred_on=:day AND w.id<:id))";
        var query = em.createNativeQuery("SELECT w.* FROM small_wins w WHERE w.user_id=:user AND " + JpaJournalWinStore.VISIBLE + after
                + " ORDER BY w.occurred_on DESC, w.id DESC", SmallWin.class).setParameter("user", userId);
        if (afterDay != null) query.setParameter("day", afterDay).setParameter("id", afterId);
        @SuppressWarnings("unchecked")
        List<SmallWin> rows = query.setMaxResults(limit).getResultList();
        return rows.stream().map(JpaWinStore::win).toList();
    }

    @Override public List<Instant> createdTimes(UUID userId) {
        return em.createQuery("select w.createdAt from SmallWin w where w.userId=:user and w.source='USER' order by w.createdAt", Instant.class)
                .setParameter("user", userId).getResultList();
    }

    @Override public Optional<Win> find(UUID userId, UUID id) {
        @SuppressWarnings("unchecked")
        List<SmallWin> rows = em.createNativeQuery("SELECT w.* FROM small_wins w WHERE w.user_id=:user AND w.id=:id AND "
                + JpaJournalWinStore.VISIBLE, SmallWin.class).setParameter("user", userId).setParameter("id", id).getResultList();
        return rows.stream().findFirst().map(JpaWinStore::win);
    }

    @Override public boolean update(Win win, long expectedVersion) {
        int changed = em.createQuery("""
                update SmallWin w set w.encryptedText=:text, w.textIv=:iv, w.textWrappedKey=:key, w.textKeyVersion=:keyVersion,
                    w.occurredOn=:day, w.journalEntryId=:entry, w.updatedAt=:at, w.rowVersion=:next,
                    w.source='USER', w.sourceVersion=null
                where w.userId=:user and w.id=:id and w.rowVersion=:expected
                """).setParameter("text", win.text().ciphertext()).setParameter("iv", win.text().iv())
                .setParameter("key", win.text().wrappedKey()).setParameter("keyVersion", win.text().keyVersion())
                .setParameter("day", win.occurredOn()).setParameter("entry", win.journalEntryId())
                .setParameter("at", win.updatedAt()).setParameter("next", win.version())
                .setParameter("user", win.userId()).setParameter("id", win.id())
                .setParameter("expected", expectedVersion).executeUpdate();
        em.clear();
        return changed == 1;
    }

    @Override public boolean delete(UUID userId, UUID id) {
        return em.createQuery("delete from SmallWin w where w.userId=:user and w.id=:id")
                .setParameter("user", userId).setParameter("id", id).executeUpdate() == 1;
    }

    private static Win win(SmallWin row) {
        return new Win(row.id, row.userId, new Encrypted(row.encryptedText, row.textIv, row.textWrappedKey, row.textKeyVersion),
                row.occurredOn, row.journalEntryId, row.createdAt, row.updatedAt, row.rowVersion,
                row.sourceVersion);
    }
}
