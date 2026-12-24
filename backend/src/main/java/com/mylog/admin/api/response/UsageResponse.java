package com.mylog.admin.api.response;

import com.mylog.admin.application.UsageStore;

import java.math.BigDecimal;

public record UsageResponse(long requests, long serverErrors, long rateLimited, long aiCalls, long tokens,
        BigDecimal estimatedCostUsd) {
    static UsageResponse from(UsageStore.Usage u) {
        return new UsageResponse(u.requests(), u.serverErrors(), u.rateLimited(), u.aiCalls(), u.tokens(),
                u.estimatedCostUsd());
    }
}
