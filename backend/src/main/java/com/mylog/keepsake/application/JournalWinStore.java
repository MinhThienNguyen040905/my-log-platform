package com.mylog.keepsake.application;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/** Which entries were read for small wins, and the clean-up of what no longer may be shown. */
public interface JournalWinStore {
    record Claim(UUID entryId, UUID userId, int contentVersion, LocalDate day, int attempt) {}

    /**
     * Takes one readable entry version, dated {@code from} or later, of an active user who agreed to it. The claim is
     * free again at {@code leaseUntil}; an entry version is tried at most {@code maxAttempts} times.
     */
    Optional<Claim> claim(LocalDate from, int maxAttempts, Instant now, Instant leaseUntil);
    void retryAt(Claim claim, Instant at);
    /** Locks the claim's row; false when the user edited, deleted or closed it meanwhile. */
    boolean lock(Claim claim);
    /** Records the reading; {@code win} replaces what the entry's older version gave, null means nothing was found. */
    void finish(Claim claim, WinStore.Win win, Instant now);
    /** The user took over or removed what was found: never read this entry again. */
    void close(UUID userId, UUID entryId, Instant now);
    /** Deletes sentences that are no longer visible, and forgets readings of users who switched this off. */
    int purge();
}
