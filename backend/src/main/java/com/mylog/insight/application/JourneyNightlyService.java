package com.mylog.insight.application;

import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.JourneyCallBudget;
import com.mylog.analysis.application.JourneyReadService;
import com.mylog.analysis.application.TopicDataStore;
import com.mylog.analysis.application.TopicGroupingService;
import com.mylog.user.application.UserProfileUseCase;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * The nightly journey job of one user (spec/15 §7.1): B1 reads new entries, B2 groups topics on the user's fixed
 * weekday ({@code hash(userId) mod 7}), then B3–B6 refresh cards and follow-ups. Below journey consent the job
 * only deletes the user's topic data (spec/15 §7.2) and touches nothing else. Each step skips itself when it has
 * nothing to do; provider calls happen outside database transactions.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class JourneyNightlyService {
    public record Summary(String status, String reading, int entriesRead, String grouping, String cards,
                          int cardsCreated, int topicSignalsPurged) {}

    private final JourneyReadService reader;
    private final TopicGroupingService grouping;
    private final TopicDataStore topics;
    private final JourneyCardService cards;
    private final UserProfileUseCase users;
    private final JourneyJobStore jobs;
    private final InsightStore insights;
    private final Clock clock;
    private final int maxEntries;

    public JourneyNightlyService(JourneyReadService reader, TopicGroupingService grouping, TopicDataStore topics,
                                 JourneyCardService cards, UserProfileUseCase users, JourneyJobStore jobs,
                                 InsightStore insights, Clock clock,
                                 @Value("${mylog.journey.max-entries-per-night:40}") int maxEntries) {
        if (maxEntries < 1 || maxEntries > 200) throw new IllegalArgumentException("Invalid journey entries per night");
        this.reader = reader; this.grouping = grouping; this.topics = topics; this.cards = cards; this.users = users;
        this.jobs = jobs; this.insights = insights; this.clock = clock; this.maxEntries = maxEntries;
    }

    /** A queued job is run only on its own night; one picked up more than a day late is dropped as STALE. */
    static final Duration STALE_AFTER = Duration.ofHours(24);

    /**
     * Queues {@code JOURNEY_NIGHTLY} for users whose local hour is {@code localHour} and who have work (spec/15
     * §7.1 "chỉ xếp job khi có việc"): at journey consent, an entry changed since the last job or a live card;
     * below it, topic data left to delete. Nobody else gets a job row. Returns the number of jobs queued.
     */
    public int enqueueDue(int localHour) {
        int queued = 0;
        UUID cursor = null;
        while (true) {
            var page = insights.activeUsersAfter(cursor, 500);
            for (var user : page) {
                var now = clock.instant().atZone(ZoneId.of(user.timezone()));
                if (now.getHour() != localHour) continue;
                try {
                    if (hasWork(user.userId()) && jobs.enqueue(user.userId(), now.toLocalDate(), clock.instant())) queued++;
                } catch (RuntimeException ignored) {
                    // One user's failure must not stop the run; the next poll tries again.
                }
            }
            if (page.size() < 500) return queued;
            cursor = page.getLast().userId();
        }
    }

    public boolean hasWork(UUID userId) {
        if (JourneyConsent.scope(users.consents(userId)) != JourneyConsent.Scope.JOURNEY) return topics.hasTopicData(userId);
        return jobs.entriesChangedSince(userId, jobs.lastQueued(userId).orElse(null)) || jobs.hasLiveCards(userId);
    }

    /** Runs one claimed job; returns the final error code (null when it ran). */
    public String process(JourneyJobStore.Claimed job) {
        if (job.createdAt() != null && job.createdAt().plus(STALE_AFTER).isBefore(clock.instant())) return "STALE";
        var summary = run(job.userId(), job.date(), false);
        return "OK".equals(summary.status()) || "CONSENT_REQUIRED".equals(summary.status()) ? null : summary.status();
    }

    /** {@code forceGrouping}: run B2 whatever the weekday (local development only). */
    public Summary run(UUID userId, LocalDate date, boolean forceGrouping) {
        try (var ignored = new JourneyCallBudget(Duration.ofMinutes(12))) {
            return runWithinBudget(userId, date, forceGrouping);
        }
    }

    private Summary runWithinBudget(UUID userId, LocalDate date, boolean forceGrouping) {
        if (JourneyConsent.scope(users.consents(userId)) != JourneyConsent.Scope.JOURNEY) {
            int purged = topics.hasTopicData(userId) ? topics.purge(userId).topicSignals() : 0;
            return new Summary("CONSENT_REQUIRED", "SKIPPED", 0, "SKIPPED", "SKIPPED", 0, purged);
        }
        var read = reader.readRecent(userId, date, maxEntries);
        String grouped = forceGrouping || groupingDay(userId, date) ? grouping.run(userId, date).status() : "NOT_TODAY";
        var card = cards.run(userId, date);
        String status = "READER_FAILED".equals(read.status()) || "READER_UNAVAILABLE".equals(read.status())
                ? read.status() : "FAILED".equals(grouped) || "AI_UNAVAILABLE".equals(grouped) ? "GROUPING_FAILED" : "OK";
        return new Summary(status, read.status(), read.read(), grouped, card.status(), card.created(), 0);
    }

    /** The user's fixed weekday for grouping, so the weekly provider calls are spread over the week. */
    public static boolean groupingDay(UUID userId, LocalDate date) {
        return Math.floorMod(userId.hashCode(), 7) == date.getDayOfWeek().getValue() - 1;
    }
}
