package com.mylog.admin.api.response;

import com.mylog.admin.application.SystemStatusService;

import java.time.Instant;

public record SystemStatusResponse(Instant checkedAt, SystemStatusService.Ai ai, SystemStatusService.Queue queue,
                                   SystemStatusService.AiLimit aiLimit, SystemStatusService.Api api) {
    public static SystemStatusResponse from(SystemStatusService.View v) {
        return new SystemStatusResponse(v.checkedAt(), v.ai(), v.queue(), v.aiLimit(), v.api());
    }
}
