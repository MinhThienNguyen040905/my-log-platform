package com.mylog.admin.application;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

/** The four health checks on the admin overview, with the thresholds of UC-31 §5. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class SystemStatusService {
    public enum Level { OK, ATTENTION, PROBLEM, NOT_CONFIGURED }
    public record Ai(Level level, long failedCalls) {}
    public record Queue(Level level, long waiting, long oldestWaitSeconds) {}
    public record AiLimit(Level level, long usedTokens, long limitTokens, Instant resetsAt) {}
    public record Api(Level level, long requests, long serverErrors) {}
    public record View(Instant checkedAt, Ai ai, Queue queue, AiLimit aiLimit, Api api) {}

    private final UsageStore store;
    private final Clock clock;
    private final long dailyTokenLimit;
    public SystemStatusService(UsageStore store, Clock clock,
                               @Value("${mylog.usage.ai-daily-token-limit:0}") long dailyTokenLimit) {
        this.store = store; this.clock = clock; this.dailyTokenLimit = dailyTokenLimit;
    }

    @Transactional(readOnly = true)
    public View get() {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);
        var ai = store.aiHealth(now.minus(Duration.ofHours(1)));
        var queue = store.queue(now);
        long wait = queue.oldestDue() == null ? 0 : Math.max(0, Duration.between(queue.oldestDue(), now).toSeconds());
        var usage = AdminUsageService.total(store.daily(null, today, today));
        return new View(now, new Ai(ai(ai.failed(), ai.succeeded()), ai.failed()),
                new Queue(queue(wait), queue.waiting(), wait),
                new AiLimit(limit(usage.tokens(), dailyTokenLimit), usage.tokens(), Math.max(0, dailyTokenLimit),
                        today.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant()),
                new Api(api(usage.requests(), usage.serverErrors()), usage.requests(), usage.serverErrors()));
    }

    static Level ai(long failed, long succeeded) {
        if (failed == 0) return Level.OK;
        return failed >= 3 && succeeded == 0 ? Level.PROBLEM : Level.ATTENTION;
    }
    static Level queue(long oldestWaitSeconds) {
        if (oldestWaitSeconds >= 3600) return Level.PROBLEM;
        return oldestWaitSeconds >= 900 ? Level.ATTENTION : Level.OK;
    }
    static Level limit(long used, long limit) {
        if (limit <= 0) return Level.NOT_CONFIGURED;
        if (used >= limit) return Level.PROBLEM;
        return used >= limit * 0.8 ? Level.ATTENTION : Level.OK;
    }
    static Level api(long requests, long serverErrors) {
        if (serverErrors >= 5 && serverErrors >= requests * 0.05) return Level.PROBLEM;
        return serverErrors > 0 && serverErrors >= requests * 0.01 ? Level.ATTENTION : Level.OK;
    }
}
