package com.mylog.admin.api.response;

import com.mylog.admin.application.UsageStore;

import java.math.BigDecimal;
import java.time.LocalDate;

public record DailyUsageResponse(LocalDate date, long requests, long serverErrors, long rateLimited, long aiCalls, long tokens,
        BigDecimal estimatedCostUsd) {
    static DailyUsageResponse from(UsageStore.DailyUsage day) {
        var u = day.usage();
        return new DailyUsageResponse(day.date(), u.requests(), u.serverErrors(), u.rateLimited(), u.aiCalls(), u.tokens(),
                u.estimatedCostUsd());
    }
}
