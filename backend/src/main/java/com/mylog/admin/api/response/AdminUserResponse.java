package com.mylog.admin.api.response;

import com.mylog.identity.application.AdminAccountStore;
import java.time.Instant;
import java.util.UUID;

/** {@code plan}/{@code planExpiresAt} are the stored plan; {@code effectivePlan} is the one in force now (UC-30). */
public record AdminUserResponse(UUID id, String status, Instant createdAt, Instant lastLoginAt, long version,
                                String plan, Instant planExpiresAt, String effectivePlan) {
    public static AdminUserResponse from(AdminAccountStore.Metadata m, String effectivePlan) {
        return new AdminUserResponse(m.id(),m.status(),m.createdAt(),m.lastLoginAt(),m.version(),
                m.plan().tier(),m.plan().expiresAt(),effectivePlan);
    }
}
