package com.mylog.journal.infrastructure;

import com.mylog.identity.application.IdentityService;
import com.mylog.journal.application.CompanionAiQuota;
import com.mylog.platform.web.RateLimitExceededException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * Daily AI-turn allowance on the durable write-quota store of {@code identity}. The UTC date is part of the
 * quota key, so each day starts a fresh counter at 00:00 UTC; no schema change is needed.
 */
@Component
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class IdentityCompanionAiQuota implements CompanionAiQuota {
    private static final long ONE_DAY_SECONDS = 86_400;

    private final IdentityService identity;
    private final Clock clock;
    private final int dailyLimit;

    IdentityCompanionAiQuota(IdentityService identity, Clock clock,
                             @Value("${mylog.companion.generation.daily-limit-per-user:20}") int dailyLimit) {
        if (dailyLimit < 1) throw new IllegalArgumentException("Companion daily limit must be at least 1");
        this.identity = identity;
        this.clock = clock;
        this.dailyLimit = dailyLimit;
    }

    @Override
    public boolean tryConsume(UUID userId) {
        LocalDate utcDay = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
        try {
            identity.checkWriteQuota(userId, "companion-ai:" + utcDay, dailyLimit, ONE_DAY_SECONDS);
            return true;
        } catch (RateLimitExceededException overLimit) {
            return false;
        }
    }
}
