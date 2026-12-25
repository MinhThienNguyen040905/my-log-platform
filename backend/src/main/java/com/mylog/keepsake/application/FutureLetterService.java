package com.mylog.keepsake.application;

import com.mylog.keepsake.application.query.LetterExportView;
import com.mylog.keepsake.application.query.LetterSummaryView;
import com.mylog.keepsake.application.query.LetterView;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.crypto.SensitiveDataCipher.Encrypted;
import com.mylog.platform.id.IdGenerator;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.safety.application.SafetyPhraseRules;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

/** Letters to one's future self (UC-18). The text never reaches AI, a classifier or a log. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class FutureLetterService {
    static final int MAX_LETTERS = 200;
    static final int MAX_TITLE = 100;
    static final int MAX_BODY = 5000;
    static final int MAX_YEARS_AHEAD = 10;
    private static final String TITLE = "future_letters.title";
    private static final String BODY = "future_letters.body";
    private static final String CHANGED_ELSEWHERE = "Lá thư đã được cập nhật ở nơi khác.";

    private final LetterStore store;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;
    private final UserProfileUseCase profiles;
    private final Clock clock;

    public FutureLetterService(LetterStore store, SensitiveDataCipher cipher, IdGenerator ids,
                               UserProfileUseCase profiles, Clock clock) {
        this.store = store;
        this.cipher = cipher;
        this.ids = ids;
        this.profiles = profiles;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<LetterSummaryView> list(UUID userId) {
        LocalDate today = today(userId);
        boolean dueCards = store.dueCardEnabled(userId).orElse(true);
        return store.list(userId).stream().map(letter -> summary(letter, today, dueCards)).toList();
    }

    @Transactional
    public LetterView create(UUID userId, String title, String body, LocalDate openOn) {
        String cleanTitle = title(title);
        String cleanBody = body(body);
        LocalDate today = today(userId);
        checkOpenOn(openOn, today);
        if (store.count(userId) >= MAX_LETTERS) throw new ConflictException("LETTER_LIMIT_REACHED");
        UUID id = ids.next();
        Instant now = clock.instant();
        var letter = new LetterStore.Letter(id, userId, encryptTitle(userId, id, cleanTitle),
                cipher.encrypt(BODY, userId, id, cleanBody), openOn, null, false, now, now, 0);
        store.create(letter);
        return new LetterView(summary(letter, today, true), null, needsSupport(cleanTitle, cleanBody));
    }

    /** Opens the letter, or reads one that is already open. A letter that is not due needs {@code early}. */
    @Transactional
    public LetterView open(UUID userId, UUID id, boolean early) {
        LocalDate today = today(userId);
        var letter = require(userId, id);
        if (letter.openedAt() == null) {
            if (!due(letter, today) && !early) throw new ConflictException("LETTER_NOT_DUE");
            store.markOpened(userId, id, clock.instant());
            letter = require(userId, id);
        }
        return opened(letter, today);
    }

    /**
     * Partial update: {@code null} keeps the stored value, a blank title removes it and {@code anytime} clears
     * the date. The text can change only once the letter is open; the date only while it is closed.
     */
    @Transactional
    public LetterView update(UUID userId, UUID id, String title, String body, LocalDate openOn, boolean anytime,
                             long expectedVersion) {
        var old = require(userId, id);
        if (old.version() != expectedVersion) throw new ConflictException(CHANGED_ELSEWHERE);
        boolean opened = old.openedAt() != null;
        if (body != null && !opened) throw new ConflictException("LETTER_STILL_CLOSED");
        boolean moves = openOn != null || anytime;
        if (moves && (opened || (openOn != null && anytime))) throw new InvalidRequestException();
        LocalDate today = today(userId);
        checkOpenOn(openOn, today);
        var next = new LetterStore.Letter(id, userId,
                title == null ? old.title() : encryptTitle(userId, id, title(title)),
                body == null ? old.body() : cipher.encrypt(BODY, userId, id, body(body)),
                moves ? openOn : old.openOn(), old.openedAt(), !moves && old.dueCardDismissed(),
                old.createdAt(), clock.instant(), old.version() + 1);
        if (!store.update(next, expectedVersion)) throw new ConflictException(CHANGED_ELSEWHERE);
        if (opened) return opened(next, today);
        return new LetterView(summary(next, today, true), null, false);
    }

    @Transactional
    public void dismissDueCard(UUID userId, UUID id) {
        if (!store.dismissDueCard(userId, id)) throw notFound();
    }

    @Transactional
    public void delete(UUID userId, UUID id) {
        if (!store.delete(userId, id)) throw notFound();
    }

    @Transactional(readOnly = true)
    public boolean dueCardEnabled(UUID userId) { return store.dueCardEnabled(userId).orElse(true); }

    @Transactional
    public void setDueCardEnabled(UUID userId, boolean enabled) {
        store.saveDueCardEnabled(userId, enabled, clock.instant());
    }

    /** Everything the user wrote, closed letters included: an export is the user's own copy of their data. */
    @Transactional(readOnly = true)
    public List<LetterExportView> exportAll(UUID userId) {
        return store.list(userId).stream().map(letter -> new LetterExportView(letter.id(), decryptTitle(letter),
                decryptBody(letter), letter.openOn(), letter.openedAt(), letter.createdAt(), letter.updatedAt())).toList();
    }

    private LetterView opened(LetterStore.Letter letter, LocalDate today) {
        String body = decryptBody(letter);
        return new LetterView(summary(letter, today, true), body, needsSupport(decryptTitle(letter), body));
    }

    private LetterSummaryView summary(LetterStore.Letter letter, LocalDate today, boolean dueCards) {
        String state = letter.openedAt() != null ? "OPENED" : due(letter, today) ? "READY" : "SEALED";
        boolean dueCard = dueCards && !letter.dueCardDismissed() && letter.openOn() != null && "READY".equals(state);
        return new LetterSummaryView(letter.id(), decryptTitle(letter), letter.openOn(), state, dueCard,
                letter.createdAt(), letter.openedAt(), letter.version());
    }

    private static boolean due(LetterStore.Letter letter, LocalDate today) {
        return letter.openOn() == null || !letter.openOn().isAfter(today);
    }

    private static boolean needsSupport(String title, String body) {
        try {
            String text = (title == null ? "" : title + "\n") + body;
            return SafetyPhraseRules.match(Normalizer.normalize(text, Normalizer.Form.NFC)).isPresent();
        } catch (RuntimeException e) {
            return true;
        }
    }

    private static void checkOpenOn(LocalDate openOn, LocalDate today) {
        if (openOn != null && (!openOn.isAfter(today) || openOn.isAfter(today.plusYears(MAX_YEARS_AHEAD))))
            throw new InvalidRequestException();
    }

    private static String title(String value) {
        if (value == null || value.isBlank()) return null;
        String text = value.trim();
        if (text.length() > MAX_TITLE || text.chars().anyMatch(Character::isISOControl)) throw new InvalidRequestException();
        return text;
    }

    private static String body(String value) {
        if (value == null || value.isBlank()) throw new InvalidRequestException();
        String text = value.replace("\r\n", "\n").strip();
        if (text.length() > MAX_BODY || text.chars().anyMatch(c -> Character.isISOControl(c) && c != '\n' && c != '\t'))
            throw new InvalidRequestException();
        return text;
    }

    private Encrypted encryptTitle(UUID userId, UUID id, String title) {
        return title == null ? null : cipher.encrypt(TITLE, userId, id, title);
    }
    private String decryptTitle(LetterStore.Letter letter) {
        return letter.title() == null ? null : cipher.decrypt(TITLE, letter.userId(), letter.id(), letter.title());
    }
    private String decryptBody(LetterStore.Letter letter) {
        return cipher.decrypt(BODY, letter.userId(), letter.id(), letter.body());
    }
    private LocalDate today(UUID userId) {
        return LocalDate.now(clock.withZone(ZoneId.of(profiles.get(userId).timezone())));
    }
    private LetterStore.Letter require(UUID userId, UUID id) {
        return store.find(userId, id).orElseThrow(FutureLetterService::notFound);
    }
    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("Lá thư không tồn tại.");
    }
}
