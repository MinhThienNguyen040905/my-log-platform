package com.mylog.identity.api.response;

import java.time.Instant;

public record AdminMfaVerifyResponse(Instant verifiedUntil, int recoveryCodesLeft) {}
