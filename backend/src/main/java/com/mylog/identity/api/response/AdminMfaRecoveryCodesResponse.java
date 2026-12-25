package com.mylog.identity.api.response;

import java.util.List;

public record AdminMfaRecoveryCodesResponse(List<String> recoveryCodes) {
    @Override public String toString() { return "AdminMfaRecoveryCodesResponse[REDACTED]"; }
}
