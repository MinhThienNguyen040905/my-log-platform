package com.mylog.admin.api.response;

import com.mylog.admin.application.AdminUsageService;

import java.time.LocalDate;
import java.util.List;

public record AdminUserUsageResponse(int days, LocalDate from, LocalDate to, UsageResponse totals,
                                     List<DailyUsageResponse> daily) {
    public static AdminUserUsageResponse from(AdminUsageService.UserView v) {
        return new AdminUserUsageResponse(v.period().days(), v.period().from(), v.period().to(),
                UsageResponse.from(v.totals()), v.daily().stream().map(DailyUsageResponse::from).toList());
    }
}
