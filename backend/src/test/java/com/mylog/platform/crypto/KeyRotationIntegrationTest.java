package com.mylog.platform.crypto;

import com.mylog.TestcontainersConfiguration;
import com.mylog.checkin.application.CheckinService;
import com.mylog.checkin.application.command.PutCheckinCommand;
import com.mylog.export.application.ExportService;
import com.mylog.feedback.application.FeedbackService;
import com.mylog.identity.application.IdentityService;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.JournalTagService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.keepsake.application.AchievementService;
import com.mylog.keepsake.application.FutureLetterService;
import com.mylog.keepsake.application.SmallWinService;
import com.mylog.selfcare.application.SelfCareService;
import com.mylog.user.application.AccountDeletionService;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Every key and value here is synthetic. Each test rotates away from the keys the previous one left. */
@Import({TestcontainersConfiguration.class, KeyRotationIntegrationTest.SwitchableKeys.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.exports.enabled=true", "mylog.deletion.enabled=true",
        "spring.mail.host=localhost", "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test") @Testcontainers(disabledWithoutDocker = true)
class KeyRotationIntegrationTest {
    private static final String PASSWORD = "CorrectHorseBattery7!";

    /** Stands in for restarting the backend with other keys. */
    @TestConfiguration(proxyBeanMethods = false)
    static class SwitchableKeys {
        @Bean @Primary SwitchableCipher switchableCipher() { return new SwitchableCipher(); }
    }

    static final class SwitchableCipher implements SensitiveDataCipher {
        private MockEnvironment keys = keys(0);
        private SensitiveDataCipher cipher = cipher(keys);

        void restartWith(MockEnvironment next) { keys = next; cipher = cipher(next); }
        private static SensitiveDataCipher cipher(MockEnvironment keys) {
            return new AesGcmSensitiveDataCipher(new SensitiveDataKeys(keys), new SecureRandom());
        }
        @Override public Encrypted encrypt(String table, UUID owner, UUID row, String value) { return cipher.encrypt(table, owner, row, value); }
        @Override public String decrypt(String table, UUID owner, UUID row, Encrypted value) { return cipher.decrypt(table, owner, row, value); }
        @Override public byte[] lookupHash(String value) { return cipher.lookupHash(value); }
        @Override public byte[] tokenHash(String token) { return cipher.tokenHash(token); }
    }

    private static int generation;

    @Autowired SwitchableCipher cipher;
    @Autowired PostgreSQLContainer postgres;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserProfileUseCase profiles;
    @Autowired IdentityService identity;
    @Autowired JournalService journal;
    @Autowired JournalTagService tags;
    @Autowired FutureLetterService letters;
    @Autowired SmallWinService wins;
    @Autowired AchievementService achievements;
    @Autowired SelfCareService selfCare;
    @Autowired CheckinService checkins;
    @Autowired FeedbackService feedback;
    @Autowired ExportService exports;
    @Autowired AccountDeletionService deletion;
    @Autowired ObjectMapper mapper;
    @MockitoBean VerificationDelivery delivery;

    private MockEnvironment next;

    @BeforeEach void newKeys() {
        next = keys(++generation);
        cipher.keys.setProperty("spring.datasource.url", postgres.getJdbcUrl());
        cipher.keys.setProperty("spring.datasource.username", postgres.getUsername());
        cipher.keys.setProperty("spring.datasource.password", postgres.getPassword());
        cipher.keys.setProperty("MYLOG_ROTATION_NEW_KEY_VERSION", next.getProperty("MYLOG_IDENTITY_KEY_VERSION"));
        cipher.keys.setProperty("MYLOG_ROTATION_NEW_MASTER_KEY", next.getProperty("MYLOG_IDENTITY_MASTER_KEY"));
        cipher.keys.setProperty("MYLOG_ROTATION_NEW_LOOKUP_KEY", next.getProperty("MYLOG_IDENTITY_LOOKUP_KEY"));
    }

    @AfterEach void removeTraps() {
        jdbc.execute("DROP TRIGGER IF EXISTS trap ON feedback");
        jdbc.execute("ALTER TABLE feedback DROP COLUMN IF EXISTS encrypted_extra");
    }

    @Test void everythingStillWorksWithTheNewKeysAndOldSignInsEnd() throws Exception {
        var person = person();
        String refresh = identity.login(person.email(), PASSWORD, "Synthetic phone", "127.0.0.1").refreshToken();
        UUID gone = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO safety_events(id, user_id, subject_ref, risk_level, decision, policy_version, created_at)
                VALUES (?, ?, ?, 'NORMAL', 'ALLOW', 'test', now()), (?, NULL, ?, 'NORMAL', 'ALLOW', 'test', now())
                """, UUID.randomUUID(), person.id(), cipher.lookupHash("safety-subject:" + person.id()),
                gone, cipher.lookupHash("safety-subject:" + UUID.randomUUID()));
        byte[] payload = bytes("SELECT encrypted_payload FROM journal_entries WHERE id = ?", person.entry());
        byte[] orphan = bytes("SELECT subject_ref FROM safety_events WHERE id = ?", gone);

        var report = KeyRotationTool.run(cipher.keys, true);

        assertTrue(report.applied());
        for (String field : List.of("users.encrypted_email", "user_profiles.encrypted_profile", "journal_entries.encrypted_payload",
                "journal_tags.encrypted_name", "daily_checkins.encrypted_note", "admin_mfa.secret_ciphertext",
                "admin_mfa.pending_ciphertext", "future_letters.encrypted_title", "future_letters.encrypted_body",
                "small_wins.encrypted_text", "keepsake_settings.encrypted_motivation", "selfcare_goals.encrypted_title",
                "selfcare_goals.encrypted_description", "habits.encrypted_title", "feedback.encrypted_message",
                "export_requests.encrypted_file")) assertTrue(report.encrypted().get(field) > 0, field);
        assertTrue(report.ownerless().get("safety_events.subject_ref") > 0);
        assertThrows(IdentityService.InvalidCredentialsException.class, () -> identity.login(person.email(), PASSWORD, null, "127.0.0.1"),
                "the old keys must not find the account any more");

        cipher.restartWith(next);

        assertThrows(IdentityService.InvalidCredentialsException.class, () -> identity.refresh(refresh));
        assertEquals(person.id(), identity.login(person.email(), PASSWORD, null, "127.0.0.1").userId());
        assertEquals("Synthetic diary", journal.get(person.id(), person.entry()).title());
        assertArrayEquals(payload, bytes("SELECT encrypted_payload FROM journal_entries WHERE id = ?", person.entry()));
        // Typing the same tag again finds the existing one, so the lookup hash moved with it.
        assertEquals(person.tag(), tags.create(person.id(), "GIA ĐÌNH", null).id());
        assertEquals("Gia đình", tags.list(person.id()).getFirst().name());
        assertEquals("Synthetic reason", achievements.motivation(person.id()).text());
        assertEquals("AUTHENTICATORSECRET", secret(person.id(), "secret"));
        assertEquals("PENDINGSECRET", secret(person.id(), "pending"));
        for (byte[] subject : jdbc.queryForList("SELECT subject_ref FROM safety_events WHERE user_id = ?", byte[].class, person.id()))
            assertArrayEquals(cipher.lookupHash("safety-subject:" + person.id()), subject);
        assertArrayEquals(orphan, bytes("SELECT subject_ref FROM safety_events WHERE id = ?", gone));
        assertArrayEquals(cipher.lookupHash("deleted-user:" + person.id()),
                bytes("SELECT subject_hash FROM deletion_requests WHERE user_id = ?", person.id()));
    }

    @Test void dryRunChangesNothing() throws Exception {
        person();
        String before = fingerprint();
        var report = KeyRotationTool.run(cipher.keys, false);
        assertFalse(report.applied());
        assertTrue(report.encrypted().get("journal_entries.encrypted_payload") > 0);
        assertEquals(before, fingerprint());
    }

    @Test void failingHalfwayLeavesEverythingAsItWas() throws Exception {
        person();
        trap("RAISE EXCEPTION 'synthetic failure'"); // feedback is the last table, so the others are already rewritten
        String before = fingerprint();
        var error = assertThrows(java.sql.SQLException.class, () -> KeyRotationTool.run(cipher.keys, true));
        assertEquals("ERROR: synthetic failure", KeyRotationTool.reason(error), "the message must not repeat stored values");
        assertEquals(before, fingerprint());
    }

    @Test void aValueSavedWronglyIsNoticedBeforeCommit() throws Exception {
        person();
        trap("NEW.message_wrapped_key = OLD.message_wrapped_key; RETURN NEW");
        String before = fingerprint();
        var error = assertThrows(IllegalStateException.class, () -> KeyRotationTool.run(cipher.keys, true));
        assertTrue(error.getMessage().contains("feedback.encrypted_message"), error.getMessage());
        assertEquals(before, fingerprint());
    }

    @Test void refusesColumnsItDoesNotKnow() {
        jdbc.execute("ALTER TABLE feedback ADD COLUMN encrypted_extra BYTEA");
        var error = assertThrows(IllegalStateException.class, () -> KeyRotationTool.run(cipher.keys, false));
        assertTrue(error.getMessage().contains("feedback.encrypted_extra"), error.getMessage());
    }

    @Test void refusesTheWrongCurrentKeys() throws Exception {
        person();
        String before = fingerprint();
        for (String wrong : List.of("MYLOG_IDENTITY_MASTER_KEY", "MYLOG_IDENTITY_LOOKUP_KEY")) {
            String right = cipher.keys.getProperty(wrong);
            cipher.keys.setProperty(wrong, key(99, 9));
            assertThrows(IllegalStateException.class, () -> KeyRotationTool.run(cipher.keys, true), wrong);
            cipher.keys.setProperty(wrong, right);
        }
        assertEquals(before, fingerprint());
    }

    private record Person(UUID id, String email, UUID entry, UUID tag) {}

    private Person person() throws Exception {
        UUID id = UUID.randomUUID();
        String email = "rotate-" + id + "@example.test";
        Timestamp now = Timestamp.from(Instant.now());
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                INSERT INTO users(id, email_lookup_hash, encrypted_email, email_iv, email_wrapped_key, email_key_version,
                    password_hash, auth_provider, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'LOCAL', 'ACTIVE', ?, ?)
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), new BCryptPasswordEncoder(4).encode(PASSWORD), now, now);
        profiles.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", now.toInstant());
        UUID tag = tags.create(id, "Gia đình", null).id();
        UUID entry = journal.create(id, new CreateJournalEntryCommand("Synthetic diary", mapper.readTree("""
                {"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"A calm day"}]}]}
                """), null, now.toInstant(), "Asia/Ho_Chi_Minh", null, null, null, null, null, List.of(tag)),
                "rotate-" + UUID.randomUUID()).id();
        letters.create(id, "Synthetic title", "Synthetic letter", LocalDate.now().plusYears(1));
        wins.create(id, "Synthetic win", LocalDate.now().minusDays(1), null);
        achievements.refresh(id);
        achievements.saveMotivation(id, "Synthetic reason", 0);
        UUID goal = selfCare.createGoal(id, "SLEEP", "Synthetic goal", "Synthetic detail", LocalDate.now(), null).id();
        selfCare.createHabit(id, goal, "Synthetic habit", java.math.BigDecimal.ONE, "minutes", "DAILY", null);
        feedback.submit(id, "OTHER", "Synthetic message");
        exports.request(id, "CSV");
        exports.poll();
        checkins.put(id, LocalDate.now(), new PutCheckinCommand("Asia/Ho_Chi_Minh", null, null, null, null, null,
                "Synthetic note", List.of()));
        var secret = cipher.encrypt("admin_mfa.secret", id, id, "AUTHENTICATORSECRET");
        var pending = cipher.encrypt("admin_mfa.secret", id, id, "PENDINGSECRET");
        jdbc.update("""
                INSERT INTO admin_mfa(user_id, secret_ciphertext, secret_iv, secret_wrapped_key, secret_key_version, enabled_at,
                    last_used_step, pending_ciphertext, pending_iv, pending_wrapped_key, pending_key_version, pending_expires_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                """, id, secret.ciphertext(), secret.iv(), secret.wrappedKey(), secret.keyVersion(), now,
                pending.ciphertext(), pending.iv(), pending.wrappedKey(), pending.keyVersion(), now);
        jdbc.update("""
                INSERT INTO deletion_requests(id, user_id, subject_hash, status, requested_at, scheduled_for)
                VALUES (?, ?, ?, 'CANCELLED', ?, ?)
                """, UUID.randomUUID(), id, cipher.lookupHash("deleted-user:" + id), now, now);
        return new Person(id, email, entry, tag);
    }

    private void trap(String body) {
        jdbc.execute("CREATE OR REPLACE FUNCTION trap() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN " + body + "; END $$");
        jdbc.execute("CREATE TRIGGER trap BEFORE UPDATE ON feedback FOR EACH ROW EXECUTE FUNCTION trap()");
    }

    private String secret(UUID user, String name) {
        return jdbc.queryForObject("SELECT * FROM admin_mfa WHERE user_id = ?", (row, n) -> cipher.decrypt("admin_mfa.secret",
                user, user, new SensitiveDataCipher.Encrypted(row.getBytes(name + "_ciphertext"), row.getBytes(name + "_iv"),
                        row.getBytes(name + "_wrapped_key"), row.getString(name + "_key_version"))), user);
    }

    private byte[] bytes(String sql, UUID id) { return jdbc.queryForObject(sql, byte[].class, id); }

    /** Content of every table, so a leftover change anywhere shows. */
    private String fingerprint() {
        var all = new StringBuilder();
        for (String table : jdbc.queryForList("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1", String.class))
            all.append(table).append(jdbc.queryForObject(
                    "SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) FROM " + table + " t", String.class));
        return all.toString();
    }

    private static MockEnvironment keys(int generation) {
        var keys = new MockEnvironment().withProperty("MYLOG_IDENTITY_KEY_VERSION", "test-v" + generation)
                .withProperty("MYLOG_IDENTITY_MASTER_KEY", key(generation, 1))
                .withProperty("MYLOG_IDENTITY_LOOKUP_KEY", key(generation, 2));
        keys.setActiveProfiles("test");
        return keys;
    }

    private static String key(int generation, int purpose) {
        byte[] raw = new byte[32];
        raw[0] = (byte) generation;
        raw[1] = (byte) purpose;
        return Base64.getEncoder().encodeToString(raw);
    }
}
