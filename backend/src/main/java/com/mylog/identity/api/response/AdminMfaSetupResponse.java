package com.mylog.identity.api.response;

public record AdminMfaSetupResponse(String secret, String otpauthUri) {
    @Override public String toString() { return "AdminMfaSetupResponse[REDACTED]"; }
}
