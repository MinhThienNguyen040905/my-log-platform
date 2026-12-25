package com.mylog.identity.api.request;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** {@code password} for the first setup (absent for Google-only accounts), {@code code} for a change of phone. */
public record AdminMfaSetupRequest(@Size(max = 128) String password, @Pattern(regexp = "\\d{6}") String code) {
    @Override public String toString() { return "AdminMfaSetupRequest[REDACTED]"; }
}
