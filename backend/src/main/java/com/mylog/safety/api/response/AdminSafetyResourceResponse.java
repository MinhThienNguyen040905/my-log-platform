package com.mylog.safety.api.response;

import com.mylog.safety.application.query.AdminSafetyResourceView;

import java.time.Instant;
import java.util.UUID;

public record AdminSafetyResourceResponse(UUID id, String resourceType, String name, String contactValue,
                                          String description, String sourceUrl, String locale, String countryCode,
                                          String status, int version, UUID replacesId, Instant verifiedAt,
                                          Instant verifyDueAt, boolean visible, Instant createdAt, Instant updatedAt) {
    public static AdminSafetyResourceResponse from(AdminSafetyResourceView v) {
        return new AdminSafetyResourceResponse(v.id(), v.resourceType(), v.name(), v.contactValue(), v.description(),
                v.sourceUrl(), v.locale(), v.countryCode(), v.status(), v.version(), v.replacesId(), v.verifiedAt(),
                v.verifyDueAt(), v.visible(), v.createdAt(), v.updatedAt());
    }
}
