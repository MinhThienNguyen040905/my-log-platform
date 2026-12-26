package com.mylog.platform.crypto;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

class ReplacementKeysTest {
    private final SensitiveDataKeys current = new SensitiveDataKeys(local());

    @Test void acceptsTwoNewKeysUnderAnUnusedVersion() {
        assertEquals("v2", SensitiveDataKeys.replacing(current, "v2", key(1), key(2)).version());
    }

    @Test void refusesKeysThatWouldNotProtectAnything() throws Exception {
        String development = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
                .digest("mylog-local-test-only-key".getBytes(StandardCharsets.UTF_8)));
        for (String[] bad : new String[][]{{"local-v1", key(1), key(2)}, {" ", key(1), key(2)}, {"v".repeat(33), key(1), key(2)},
                {"v2", key(1), key(1)}, {"v2", development, key(2)}, {"v2", key(1), development},
                {"v2", "not base64!", key(2)}, {"v2", key(1), "c2hvcnQ="}})
            assertThrows(IllegalStateException.class, () -> SensitiveDataKeys.replacing(current, bad[0], bad[1], bad[2]));
    }

    private static MockEnvironment local() {
        var environment = new MockEnvironment();
        environment.setActiveProfiles("local");
        return environment;
    }

    private static String key(int seed) {
        byte[] raw = new byte[32];
        raw[0] = (byte) seed;
        return Base64.getEncoder().encodeToString(raw);
    }
}
