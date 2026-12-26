package com.mylog.platform.crypto;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.env.MockEnvironment;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

class DevelopmentKeyGuardTest {
    private static final String REMOTE = "jdbc:postgresql://db.example.test:5432/postgres";

    @ParameterizedTest
    @ValueSource(strings = {"jdbc:postgresql://localhost:5432/mylog", "jdbc:postgresql://127.0.0.1/mylog",
            "jdbc:postgresql://[::1]:5432/mylog?sslmode=disable", "jdbc:postgresql://host.docker.internal:5432/mylog"})
    void developmentKeyWorksOnThisMachine(String url) {
        assertDoesNotThrow(() -> new SensitiveDataKeys(local(url)));
    }

    @ParameterizedTest
    @ValueSource(strings = {REMOTE, "jdbc:postgresql://localhost.example.test/mylog", "jdbc:postgresql://192.168.1.4/mylog",
            "jdbc:postgresql://localhost:5432,db.example.test:5432/mylog", "jdbc:postgresql://db.example.test/localhost", ""})
    void developmentKeyIsRefusedElsewhere(String url) {
        var error = assertThrows(IllegalStateException.class, () -> new SensitiveDataKeys(local(url)));
        assertTrue(error.getMessage().contains("MYLOG_IDENTITY_MASTER_KEY"));
        assertFalse(error.getMessage().contains("example.test"), "the message must not repeat the connection");
    }

    @Test void remoteDatabaseNeedsBothOwnKeys() throws Exception {
        assertDoesNotThrow(() -> new SensitiveDataKeys(own(key(1), key(2))));
        assertThrows(IllegalStateException.class, () -> new SensitiveDataKeys(own(key(1), "")));
        assertThrows(IllegalStateException.class, () -> new SensitiveDataKeys(own("", key(2))));
        assertThrows(IllegalStateException.class, () -> new SensitiveDataKeys(own(development(), key(2))), "written out");
        assertThrows(IllegalStateException.class, () -> new SensitiveDataKeys(own(key(1), key(2))
                .withProperty("MYLOG_IDENTITY_PREVIOUS_KEYS", "local-v1:" + development())));
    }

    @Test void rotationMayStillReadWhatItReplaces() {
        assertDoesNotThrow(() -> SensitiveDataKeys.toReplace(local(REMOTE)));
    }

    private static MockEnvironment local(String url) {
        var environment = new MockEnvironment().withProperty("spring.datasource.url", url);
        environment.setActiveProfiles("local");
        return environment;
    }

    private static MockEnvironment own(String master, String lookup) {
        return local(REMOTE).withProperty("MYLOG_IDENTITY_KEY_VERSION", "v2")
                .withProperty("MYLOG_IDENTITY_MASTER_KEY", master).withProperty("MYLOG_IDENTITY_LOOKUP_KEY", lookup);
    }

    private static String development() throws Exception {
        return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
                .digest("mylog-local-test-only-key".getBytes(StandardCharsets.UTF_8)));
    }

    private static String key(int seed) {
        byte[] raw = new byte[32];
        raw[0] = (byte) seed;
        return Base64.getEncoder().encodeToString(raw);
    }
}
