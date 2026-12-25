package com.mylog.identity.application;

import java.time.Instant;
import java.util.UUID;

/** Something the owner of an admin account should hear about by email. Carries no code or secret. */
public record AdminMfaChangedEvent(UUID userId, String email, Change change, Instant at) {
    public enum Change { ENABLED, RESET, RECOVERY_USED }
}
