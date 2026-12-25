package com.mylog.journal.application;

import java.time.Instant;
import com.mylog.journal.application.query.DailyEntryCountView;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

public interface JournalStore {
    void create(JournalEntrySnapshot entry);
    Optional<JournalEntrySnapshot> find(UUID userId, UUID entryId);
    List<JournalEntrySnapshot> list(UUID userId, LocalDate from, LocalDate to, UUID tagId,
                                    Boolean favorite, Instant cursorTime, UUID cursorId, int limit);
    /** Those of {@code entryIds} that belong to the user and are not deleted; no content is read. */
    Set<UUID> existing(UUID userId, Collection<UUID> entryIds);
    List<JournalEntrySnapshot> exportAll(UUID userId, int limit);
    /** Saved, non-deleted entries per local day in [from, to], only days that have entries, oldest first. */
    List<DailyEntryCountView> dailyCounts(UUID userId, LocalDate from, LocalDate to);
    /** Local days with a saved, non-deleted entry, each once, oldest first. */
    List<LocalDate> writingDays(UUID userId);
    boolean update(JournalEntrySnapshot entry, long expectedVersion);
    boolean setFavorite(UUID userId, UUID entryId, boolean favorite, Instant now);
    boolean softDelete(UUID userId, UUID entryId, long expectedVersion, Instant now);
    boolean transitionAnalysis(UUID userId, UUID entryId, int contentVersion,
                               List<String> from, String to, UUID analysisId, Instant now);
    boolean applyRescreen(UUID userId, UUID entryId, int contentVersion,
                          String riskLevel, String analysisStatus, Instant now);
    int purgeDeletedBefore(Instant cutoff);
}
