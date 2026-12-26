package com.mylog.identity.application.result;

import java.util.UUID;

/** {@code deletionCancelled}: this sign-in cancelled a waiting account deletion (UC-23). */
public record AuthResult(UUID userId, String accessToken, String refreshToken, long expiresInSeconds,
                         boolean deletionCancelled) {}
