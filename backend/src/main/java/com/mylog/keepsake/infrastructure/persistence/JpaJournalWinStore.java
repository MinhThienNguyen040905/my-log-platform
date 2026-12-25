package com.mylog.keepsake.infrastructure.persistence;

import com.mylog.keepsake.application.JournalWinStore;
import com.mylog.keepsake.application.WinStore;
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
class JpaJournalWinStore implements JournalWinStore {
    /** Same rule as the text the journal module hands out: saved, not deleted and screened for ordinary processing. */
    private static final String READABLE = "j.deleted_at IS NULL AND j.entry_status='SAVED' AND j.risk_level IN ('NORMAL','LOW')";
    /** What the user may see: their own notes, and sentences still standing in an entry they still allow to be read. */
    static final String VISIBLE = "(w.source='USER' OR (" + consented("w") + """
             AND EXISTS (SELECT 1 FROM journal_entries j WHERE j.id=w.journal_entry_id
                AND j.content_version=w.source_version AND %s)))""".formatted(READABLE);

    private final EntityManager em;
    private final WinStore wins;

    JpaJournalWinStore(EntityManager em, WinStore wins) { this.em = em; this.wins = wins; }

    private static String consented(String owner) { return latest(owner, "SMALL_WINS") + " AND " + latest(owner, "AI_PROCESSING"); }

    private static String latest(String owner, String type) {
        return """
                COALESCE((SELECT c.granted FROM user_consents c WHERE c.user_id=%s.user_id AND c.consent_type='%s'
                    ORDER BY c.decided_at DESC, c.id DESC LIMIT 1), FALSE)""".formatted(owner, type);
    }

    @Override public Optional<Claim> claim(LocalDate from, int maxAttempts, Instant now, Instant leaseUntil) {
        // Two workers may pick the same entry; the conflict clause lets only the first one have it.
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                INSERT INTO small_win_readings AS r (journal_entry_id,user_id,content_version,status,attempts,next_attempt_at,updated_at)
                SELECT j.id, j.user_id, j.content_version, 'READING', 1, :lease, :now FROM journal_entries j
                JOIN users u ON u.id=j.user_id AND u.status='ACTIVE'
                LEFT JOIN small_win_readings p ON p.journal_entry_id=j.id
                WHERE j.local_date>=:from AND %s AND %s
                    AND (p.journal_entry_id IS NULL OR (p.status<>'CLOSED' AND (p.content_version<>j.content_version
                        OR (p.status='READING' AND p.next_attempt_at<=:now AND p.attempts<:max))))
                ORDER BY j.local_date DESC, j.id LIMIT 1
                ON CONFLICT (journal_entry_id) DO UPDATE SET status='READING', next_attempt_at=:lease, updated_at=:now,
                    attempts=CASE WHEN r.content_version=EXCLUDED.content_version THEN r.attempts+1 ELSE 1 END,
                    content_version=EXCLUDED.content_version
                WHERE r.status<>'CLOSED' AND (r.content_version<>EXCLUDED.content_version
                    OR (r.status='READING' AND r.next_attempt_at<=:now AND r.attempts<:max))
                RETURNING r.journal_entry_id, r.user_id, r.content_version, r.attempts
                """.formatted(READABLE, consented("j"))).setParameter("lease", leaseUntil).setParameter("now", now)
                .setParameter("from", from).setParameter("max", maxAttempts).getResultList();
        if (rows.isEmpty()) return Optional.empty();
        Object[] row = rows.getFirst();
        LocalDate day = (LocalDate) em.createNativeQuery("SELECT local_date FROM journal_entries WHERE id=:id", LocalDate.class)
                .setParameter("id", row[0]).getSingleResult();
        return Optional.of(new Claim((UUID) row[0], (UUID) row[1], ((Number) row[2]).intValue(), day, ((Number) row[3]).intValue()));
    }

    @Override public void retryAt(Claim claim, Instant at) {
        em.createNativeQuery("""
                UPDATE small_win_readings SET next_attempt_at=:at
                WHERE journal_entry_id=:entry AND content_version=:version AND status='READING' AND attempts=:attempt
                """).setParameter("at", at).setParameter("entry", claim.entryId()).setParameter("version", claim.contentVersion())
                .setParameter("attempt", claim.attempt()).executeUpdate();
    }

    @Override public boolean lock(Claim claim) {
        return !em.createNativeQuery("""
                SELECT journal_entry_id FROM small_win_readings
                WHERE journal_entry_id=:entry AND content_version=:version AND status='READING' AND attempts=:attempt FOR UPDATE
                """, UUID.class).setParameter("entry", claim.entryId()).setParameter("version", claim.contentVersion())
                .setParameter("attempt", claim.attempt()).getResultList().isEmpty();
    }

    @Override public void finish(Claim claim, WinStore.Win win, Instant now) {
        em.createNativeQuery("DELETE FROM small_wins WHERE user_id=:user AND journal_entry_id=:entry AND source='JOURNAL'")
                .setParameter("user", claim.userId()).setParameter("entry", claim.entryId()).executeUpdate();
        if (win != null) wins.create(win);
        em.createNativeQuery("UPDATE small_win_readings SET status='DONE', updated_at=:now WHERE journal_entry_id=:entry")
                .setParameter("now", now).setParameter("entry", claim.entryId()).executeUpdate();
    }

    @Override public void close(UUID userId, UUID entryId, Instant now) {
        em.createNativeQuery("UPDATE small_win_readings SET status='CLOSED', updated_at=:now WHERE user_id=:user AND journal_entry_id=:entry")
                .setParameter("now", now).setParameter("user", userId).setParameter("entry", entryId).executeUpdate();
    }

    @Override public int purge() {
        int removed = em.createNativeQuery("DELETE FROM small_wins w WHERE NOT " + VISIBLE).executeUpdate();
        em.createNativeQuery("DELETE FROM small_win_readings r WHERE r.status<>'CLOSED' AND NOT (" + consented("r") + ")").executeUpdate();
        return removed;
    }
}
