package com.mylog.identity.api.request;

import jakarta.validation.constraints.Size;

/**
 * Exactly one of {@code code} (web: authorization code, {@code redirect_uri=postmessage}) or {@code idToken}
 * (mobile: ID token from native Google Sign-In configured with the web client ID) must be present.
 */
public record GoogleAuthRequest(
        @Size(max = 2048)
        String code,

        @Size(max = 4096)
        String idToken,

        @Size(max = 64)
        String timezone,

        @Size(max = 16)
        String locale,

        @Size(max = 120)
        String deviceName
) {
}
