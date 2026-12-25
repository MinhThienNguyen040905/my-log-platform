package com.mylog.keepsake.application;

import com.mylog.checkin.application.CheckinService;
import com.mylog.journal.application.JournalService;
import com.mylog.keepsake.application.query.AchievementsView;
import com.mylog.keepsake.application.query.MotivationView;
import com.mylog.keepsake.domain.Achievement;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.selfcare.application.SelfCareService;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Achievements and the reason the user started writing (UC-33). Once recorded, an achievement is never taken away. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AchievementService {
    static final int MAX_MOTIVATION = 500;
    private static final String MOTIVATION = "keepsake_settings.motivation";

    private final AchievementStore store;
    private final LetterStore letters;
    private final WinStore wins;
    private final JournalService journals;
    private final CheckinService checkins;
    private final SelfCareService selfcare;
    private final UserProfileUseCase profiles;
    private final SensitiveDataCipher cipher;
    private final Clock clock;

    public AchievementService(AchievementStore store, LetterStore letters, WinStore wins, JournalService journals,
                              CheckinService checkins, SelfCareService selfcare, UserProfileUseCase profiles,
                              SensitiveDataCipher cipher, Clock clock) {
        this.store = store;
        this.letters = letters;
        this.wins = wins;
        this.journals = journals;
        this.checkins = checkins;
        this.selfcare = selfcare;
        this.profiles = profiles;
        this.cipher = cipher;
        this.clock = clock;
    }

    /** What has been recorded so far. Records nothing, so the next refresh can still announce what is new. */
    @Transactional(readOnly = true)
    public List<AchievementsView.Item> list(UUID userId) {
        return store.list(userId).stream().map(item -> new AchievementsView.Item(item.code(), item.earnedOn())).toList();
    }

    /** Works out what the user has reached and records what is new. Safe to repeat and to run in parallel. */
    @Transactional
    public AchievementsView refresh(UUID userId) {
        ZoneId zone = ZoneId.of(profiles.get(userId).timezone());
        List<LocalDate> writingDays = journals.writingDays(userId);
        List<LocalDate> completions = selfcare.completionDays(userId);
        List<LocalDate> winDays = wins.createdTimes(userId).stream().map(at -> day(at, zone)).toList();
        var activity = new Achievement.Activity(writingDays, checkins.firstDay(userId).orElse(null),
                letters.firstCreatedAt(userId).map(at -> day(at, zone)).orElse(null),
                selfcare.firstGoalCompletedAt(userId).map(at -> day(at, zone)).orElse(null), completions, winDays);
        List<String> added = new ArrayList<>();
        Achievement.earned(activity).forEach((achievement, day) -> {
            if (store.record(userId, achievement.name(), day, clock.instant())) added.add(achievement.name());
        });
        return new AchievementsView(list(userId), added, new AchievementsView.Summary(
                writingDays.isEmpty() ? null : writingDays.getFirst(), writingDays.size(), completions.size(), winDays.size()));
    }

    @Transactional(readOnly = true)
    public MotivationView motivation(UUID userId) {
        var saved = store.motivation(userId);
        return new MotivationView(saved.text() == null ? null : cipher.decrypt(MOTIVATION, userId, userId, saved.text()),
                saved.version());
    }

    /** A blank text removes the sentence. */
    @Transactional
    public MotivationView saveMotivation(UUID userId, String text, long expectedVersion) {
        if (text == null) throw new InvalidRequestException();
        String clean = text.replace("\r\n", "\n").strip();
        if (clean.length() > MAX_MOTIVATION || clean.chars().anyMatch(c -> Character.isISOControl(c) && c != '\n' && c != '\t'))
            throw new InvalidRequestException();
        if (!store.saveMotivation(userId, clean.isEmpty() ? null : cipher.encrypt(MOTIVATION, userId, userId, clean),
                expectedVersion, clock.instant()))
            throw new ConflictException("Nội dung đã được cập nhật ở nơi khác.");
        return new MotivationView(clean.isEmpty() ? null : clean, expectedVersion + 1);
    }

    private static LocalDate day(Instant at, ZoneId zone) { return at.atZone(zone).toLocalDate(); }
}
