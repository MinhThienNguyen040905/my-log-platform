package com.mylog.admin.api.response;

import com.mylog.identity.application.AdminAccountStore;

import java.time.Instant;
import java.util.UUID;

/** One admin action on an account: codes only, no content. */
public record AdminActionResponse(UUID id, UUID actorUserId, String action, String reasonCode, Instant occurredAt) {
    public static AdminActionResponse from(AdminAccountStore.Action a) {
        return new AdminActionResponse(a.id(), a.actorUserId(), a.action(), a.reasonCode(), a.occurredAt());
    }
}
