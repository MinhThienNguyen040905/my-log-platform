package com.mylog.admin.api.response;

import com.mylog.admin.application.AdminUsageService;

import java.time.LocalDate;
import java.util.List;

public record AdminUsageResponse(int days, LocalDate from, LocalDate to, UsageResponse totals,
                                 List<DailyUsageResponse> daily, List<OperationUsageResponse> operations,
                                 List<RankedUserUsageResponse> topUsers) {
    public static AdminUsageResponse from(AdminUsageService.Overview v) {
        return new AdminUsageResponse(v.period().days(), v.period().from(), v.period().to(), UsageResponse.from(v.totals()),
                v.daily().stream().map(DailyUsageResponse::from).toList(),
                v.operations().stream().map(OperationUsageResponse::from).toList(),
                v.topUsers().stream().map(RankedUserUsageResponse::from).toList());
    }
}
