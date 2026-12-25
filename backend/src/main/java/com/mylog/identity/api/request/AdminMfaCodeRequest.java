package com.mylog.identity.api.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record AdminMfaCodeRequest(@NotNull @Pattern(regexp = "\\d{6}") String code) {
    @Override public String toString() { return "AdminMfaCodeRequest[REDACTED]"; }
}
