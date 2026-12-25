package com.mylog.identity.api.request;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record AdminMfaVerifyRequest(@Pattern(regexp = "\\d{6}") String code, @Size(min = 1, max = 40) String recoveryCode) {
    @AssertTrue(message = "Gửi đúng một trong hai: code hoặc recoveryCode.")
    boolean isExactlyOne() { return (code == null) != (recoveryCode == null); }
    @Override public String toString() { return "AdminMfaVerifyRequest[REDACTED]"; }
}
