package com.mylog.platform.crypto;

import org.springframework.boot.Banner;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.core.env.Environment;

import java.security.SecureRandom;
import java.sql.BatchUpdateException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.Map;
import java.util.TimeZone;

/**
 * Command line entry of the key rotation. Starts no part of the application (no Flyway, workers or HTTP): it only
 * reads the same configuration, so the old keys are exactly the ones the backend uses. Dry run unless {@code --apply}.
 */
public final class KeyRotationTool {

    public static void main(String[] args) {
        // The driver sends this name to PostgreSQL, and some servers reject Windows' "Asia/Saigon".
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        boolean apply = Arrays.asList(args).contains("--apply");
        try (var context = new SpringApplicationBuilder(KeyRotationTool.class)
                .web(WebApplicationType.NONE).bannerMode(Banner.Mode.OFF).logStartupInfo(false).run()) {
            print(run(context.getEnvironment(), apply));
        } catch (IllegalStateException | SQLException e) {
            System.err.println("Key rotation stopped: " + reason(e));
            System.exit(1);
        }
    }

    /** A failed batch repeats its statement with the values, and PostgreSQL adds row details on later lines. */
    static String reason(Exception e) {
        Throwable cause = e instanceof BatchUpdateException && e.getCause() != null ? e.getCause() : e;
        if (cause instanceof BatchUpdateException) return "a batch of updates failed";
        return String.valueOf(cause.getMessage()).lines().findFirst().orElse("unknown reason");
    }

    static KeyRotation.Report run(Environment environment, boolean apply) throws SQLException {
        var currentKeys = SensitiveDataKeys.toReplace(environment);
        var nextKeys = SensitiveDataKeys.replacing(currentKeys, required(environment, "MYLOG_ROTATION_NEW_KEY_VERSION"),
                required(environment, "MYLOG_ROTATION_NEW_MASTER_KEY"), required(environment, "MYLOG_ROTATION_NEW_LOOKUP_KEY"));
        var random = new SecureRandom();
        var rotation = new KeyRotation(new AesGcmSensitiveDataCipher(currentKeys, random),
                new AesGcmSensitiveDataCipher(nextKeys, random), nextKeys.version());
        try (Connection db = DriverManager.getConnection(required(environment, "spring.datasource.url"),
                environment.getProperty("spring.datasource.username"), environment.getProperty("spring.datasource.password"))) {
            System.out.println("Database: " + db.getMetaData().getURL().replaceAll("[?].*", ""));
            return rotation.run(db, apply);
        }
    }

    private static String required(Environment environment, String name) {
        String value = environment.getProperty(name);
        if (value == null || value.isBlank()) throw new IllegalStateException(name + " is required");
        return value;
    }

    private static void print(KeyRotation.Report report) {
        section("Encrypted values", report.encrypted());
        section("Keyed hashes", report.hashes());
        section("Hashes kept as they are (their account is gone)", report.ownerless());
        section("Rows deleted (sign-ins, codes, limits)", report.discarded());
        System.out.println(report.applied()
                ? "DONE: everything now uses the new keys. Move them to MYLOG_IDENTITY_* before starting the backend."
                : "DRY RUN: nothing was changed. All values open with the current keys. Add --apply to rotate.");
    }

    private static void section(String title, Map<String, Integer> counts) {
        System.out.println(title + ": " + counts.values().stream().mapToInt(Integer::intValue).sum());
        counts.forEach((name, count) -> { if (count > 0) System.out.printf("  %-45s %d%n", name, count); });
    }
}
