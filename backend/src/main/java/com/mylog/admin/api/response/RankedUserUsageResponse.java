package com.mylog.admin.api.response;

import com.mylog.admin.application.AdminUsageService;

import java.math.BigDecimal;
import java.util.UUID;

public record RankedUserUsageResponse(UUID userId, String effectivePlan, long requests, long serverErrors, long rateLimited, long aiCalls, long tokens,
        BigDecimal estimatedCostUsd) {
    static RankedUserUsageResponse from(AdminUsageService.RankedUser user) {
        var u = user.usage();
        return new RankedUserUsageResponse(user.userId(), user.effectivePlan(), u.requests(), u.serverErrors(), u.rateLimited(), u.aiCalls(), u.tokens(),
                u.estimatedCostUsd());
    }
}
