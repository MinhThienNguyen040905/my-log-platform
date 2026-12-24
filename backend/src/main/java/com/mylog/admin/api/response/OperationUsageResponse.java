package com.mylog.admin.api.response;

import com.mylog.admin.application.UsageStore;

import java.math.BigDecimal;

public record OperationUsageResponse(String operation, String model, long aiCalls, long tokens,
                                     BigDecimal estimatedCostUsd) {
    static OperationUsageResponse from(UsageStore.OperationUsage o) {
        return new OperationUsageResponse(o.operation(), o.model(), o.aiCalls(), o.tokens(), o.estimatedCostUsd());
    }
}
