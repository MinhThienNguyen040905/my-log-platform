package com.mylog.keepsake.application;

import com.mylog.journal.application.JournalService;
import com.mylog.keepsake.application.query.WinPage;
import com.mylog.keepsake.application.query.WinView;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Base64;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/** Small wins (UC-19): what the user writes down, plus sentences {@link JournalWinService} found. AI never reads the user's notes. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class SmallWinService {
    static final int MAX_WINS = 1000;
    static final int MAX_TEXT = 500;
    static final int MAX_PAGE = 50;
    private static final LocalDate EARLIEST = LocalDate.of(1900, 1, 1);
    static final String TEXT = "small_wins.text";
    private static final String CHANGED_ELSEWHERE = "Tiến bộ nhỏ đã được cập nhật ở nơi khác.";

    private final WinStore store;
    private final JournalWinStore readings;
    private final JournalService journals;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;
    private final UserProfileUseCase profiles;
    private final Clock clock;

    public SmallWinService(WinStore store, JournalWinStore readings, JournalService journals, SensitiveDataCipher cipher, IdGenerator ids,
                           UserProfileUseCase profiles, Clock clock) {
        this.store = store;
        this.readings = readings;
        this.journals = journals;
        this.cipher = cipher;
        this.ids = ids;
        this.profiles = profiles;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public WinPage list(UUID userId, String cursor, int limit) {
        if (limit < 1 || limit > MAX_PAGE) throw new InvalidRequestException();
        Position after = decode(cursor);
        var rows = store.list(userId, after == null ? null : after.day(), after == null ? null : after.id(), limit + 1);
        boolean more = rows.size() > limit;
        var page = more ? rows.subList(0, limit) : rows;
        return new WinPage(views(userId, page), more ? encode(page.getLast()) : null);
    }

    @Transactional
    public WinView create(UUID userId, String text, LocalDate occurredOn, UUID journalEntryId) {
        String clean = text(text);
        checkDay(userId, occurredOn);
        checkEntry(userId, journalEntryId);
        if (store.count(userId) >= MAX_WINS) throw new ConflictException("WIN_LIMIT_REACHED");
        UUID id = ids.next();
        Instant now = clock.instant();
        var win = new WinStore.Win(id, userId, cipher.encrypt(TEXT, userId, id, clean), occurredOn, journalEntryId, now, now, 0, null);
        store.create(win);
        return view(win, journalEntryId);
    }

    /** An edited sentence from the journal becomes the user's own note. Partial update: {@code null} keeps the stored value and {@code unlinkEntry} removes the journal link. */
    @Transactional
    public WinView update(UUID userId, UUID id, String text, LocalDate occurredOn, UUID journalEntryId,
                          boolean unlinkEntry, long expectedVersion) {
        var old = store.find(userId, id).orElseThrow(SmallWinService::notFound);
        if (old.version() != expectedVersion) throw new ConflictException(CHANGED_ELSEWHERE);
        if (journalEntryId != null && unlinkEntry) throw new InvalidRequestException();
        if (occurredOn != null) checkDay(userId, occurredOn);
        checkEntry(userId, journalEntryId);
        var next = new WinStore.Win(id, userId, text == null ? old.text() : cipher.encrypt(TEXT, userId, id, text(text)),
                occurredOn == null ? old.occurredOn() : occurredOn,
                unlinkEntry ? null : journalEntryId == null ? old.journalEntryId() : journalEntryId,
                old.createdAt(), clock.instant(), old.version() + 1, null);
        if (!store.update(next, expectedVersion)) throw new ConflictException(CHANGED_ELSEWHERE);
        if (old.fromJournal()) readings.close(userId, old.journalEntryId(), clock.instant());
        return views(userId, List.of(next)).getFirst();
    }

    @Transactional
    public void delete(UUID userId, UUID id) {
        var win = store.find(userId, id).orElseThrow(SmallWinService::notFound);
        // Close first: a reading that is just finishing waits for this row and then stops.
        if (win.fromJournal()) readings.close(userId, win.journalEntryId(), clock.instant());
        if (!store.delete(userId, id)) throw notFound();
    }

    @Transactional(readOnly = true)
    public List<WinView> exportAll(UUID userId) {
        return views(userId, store.list(userId, null, null, MAX_WINS));
    }

    private List<WinView> views(UUID userId, List<WinStore.Win> wins) {
        // A deleted entry stays in the table for a while, so the foreign key alone does not clear the link.
        Set<UUID> entries = journals.existing(userId,
                wins.stream().map(WinStore.Win::journalEntryId).filter(Objects::nonNull).distinct().toList());
        return wins.stream().map(win -> view(win,
                win.journalEntryId() != null && entries.contains(win.journalEntryId()) ? win.journalEntryId() : null)).toList();
    }

    private WinView view(WinStore.Win win, UUID entryId) {
        return new WinView(win.id(), cipher.decrypt(TEXT, win.userId(), win.id(), win.text()), win.occurredOn(), entryId,
                win.createdAt(), win.updatedAt(), win.version(), win.fromJournal() ? "JOURNAL" : "USER");
    }

    private void checkDay(UUID userId, LocalDate day) {
        LocalDate today = LocalDate.now(clock.withZone(ZoneId.of(profiles.get(userId).timezone())));
        if (day == null || day.isAfter(today) || day.isBefore(EARLIEST)) throw new InvalidRequestException();
    }

    private void checkEntry(UUID userId, UUID entryId) {
        if (entryId != null && journals.existing(userId, List.of(entryId)).isEmpty())
            throw new ResourceNotFoundException("Bài nhật ký không tồn tại.");
    }

    private static String text(String value) {
        if (value == null || value.isBlank()) throw new InvalidRequestException();
        String text = value.replace("\r\n", "\n").strip();
        if (text.length() > MAX_TEXT || text.chars().anyMatch(c -> Character.isISOControl(c) && c != '\n' && c != '\t'))
            throw new InvalidRequestException();
        return text;
    }

    private record Position(LocalDate day, UUID id) {}

    private static Position decode(String cursor) {
        if (cursor == null || cursor.isBlank()) return null;
        try {
            String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|", 2);
            return new Position(LocalDate.parse(parts[0]), UUID.fromString(parts[1]));
        } catch (RuntimeException e) {
            throw new InvalidRequestException();
        }
    }

    private static String encode(WinStore.Win win) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString((win.occurredOn() + "|" + win.id()).getBytes(StandardCharsets.UTF_8));
    }

    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("Tiến bộ nhỏ không tồn tại.");
    }
}
