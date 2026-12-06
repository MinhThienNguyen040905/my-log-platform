package com.mylog.platform.crypto;

import org.springframework.mock.env.MockEnvironment;
import java.security.SecureRandom;
import java.util.Base64;

/** Real envelope encryption with synthetic keys; never reads the developer's environment. */
public final class TestCiphers {
    private TestCiphers() {}
    public static SensitiveDataCipher create() {
        var env = new MockEnvironment()
                .withProperty("MYLOG_IDENTITY_MASTER_KEY", Base64.getEncoder().encodeToString(new byte[32]))
                .withProperty("MYLOG_IDENTITY_LOOKUP_KEY", Base64.getEncoder().encodeToString(new byte[32]));
        env.setActiveProfiles("test");
        return new AesGcmSensitiveDataCipher(new SensitiveDataKeys(env), new SecureRandom());
    }
}
