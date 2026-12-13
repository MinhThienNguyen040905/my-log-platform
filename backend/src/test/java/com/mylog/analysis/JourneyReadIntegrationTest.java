package com.mylog.analysis;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.JourneyReadService;
import com.mylog.analysis.application.TopicDataStore;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Journey reader (B1) with the keyword extractor against PostgreSQL. Synthetic data only. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.patterns.extractor=fake", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class JourneyReadIntegrationTest {
    static final String MEETING = "Sáng họp với sếp, mệt quá. Lỡ dự án trễ thêm một tuần nữa thì coi như sự nghiệp tiêu tan.";
    static final String RUN = "Chiều đi chạy bộ thấy thoải mái hẳn.";
    static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired JourneyReadService reader;
    @Autowired TopicDataStore topics;
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @MockitoBean VerificationDelivery delivery;

    @Test void nothingIsReadWithoutConsent() throws Exception {
        UUID user = user();
        entry(user, MEETING, "NORMAL");
        assertEquals("CONSENT_REQUIRED", reader.readRecent(user, today(), 40).status());
        users.decideConsent(user, "THINKING_PATTERNS", JourneyConsent.DOCUMENT_VERSION, true);
        assertEquals("CONSENT_REQUIRED", reader.readRecent(user, today(), 40).status(), "AI_PROCESSING is needed too");
        assertEquals(0, count("entry_pattern_extractions where user_id=?", user));
    }

    @Test void journeyScopeStoresTopicsEncryptedWithMoodAndSignals() throws Exception {
        UUID user = user();
        UUID meeting = entry(user, MEETING, "NORMAL");
        UUID run = entry(user, RUN, "LOW");
        UUID risky = entry(user, MEETING, "HIGH");
        consent(user, JourneyConsent.DOCUMENT_VERSION);

        var summary = reader.readRecent(user, today(), 40);
        assertEquals("OK", summary.status());
        assertEquals(2, summary.read());
        assertEquals(3, summary.topics(), "meeting: họp với sếp + công việc; run: chạy bộ");
        assertEquals(1, summary.signals());
        assertEquals(0, count("entry_pattern_extractions where journal_entry_id=?", risky), "HIGH risk is never read");

        var extraction = jdbc.queryForMap("select taxonomy_version, entry_valence, topics_stored from entry_pattern_extractions"
                + " where journal_entry_id=?", meeting);
        assertEquals(JourneyReadService.TAXONOMY_VERSION, extraction.get("taxonomy_version"));
        assertEquals(-1, ((Number) extraction.get("entry_valence")).intValue());
        assertEquals(true, extraction.get("topics_stored"));

        var topic = jdbc.queryForMap("select id, valence, encrypted_subject, subject_iv, subject_wrapped_key, subject_key_version,"
                + " subject_hmac, encrypted_quote, group_id from entry_topic_signals where journal_entry_id=? and position=0", meeting);
        byte[] subject = (byte[]) topic.get("encrypted_subject");
        assertFalse(new String(subject, StandardCharsets.UTF_8).contains("sếp"), "stored encrypted");
        assertEquals("họp với sếp", cipher.decrypt("entry_topic_signals.subject", user, (UUID) topic.get("id"),
                new SensitiveDataCipher.Encrypted(subject, (byte[]) topic.get("subject_iv"),
                        (byte[]) topic.get("subject_wrapped_key"), (String) topic.get("subject_key_version"))));
        assertEquals(-1, ((Number) topic.get("valence")).intValue());
        assertNull(topic.get("group_id"), "grouping waits for the weekly B2 run");
        assertEquals(1, count("entry_topic_signals where journal_entry_id=? and valence=1", run));

        UUID other = user();
        UUID othersRun = entry(other, RUN, "NORMAL");
        consent(other, JourneyConsent.DOCUMENT_VERSION);
        reader.readRecent(other, today(), 40);
        byte[] mine = jdbc.queryForObject("select subject_hmac from entry_topic_signals where journal_entry_id=?", byte[].class, run);
        byte[] theirs = jdbc.queryForObject("select subject_hmac from entry_topic_signals where journal_entry_id=?", byte[].class, othersRun);
        assertFalse(java.util.Arrays.equals(mine, theirs), "equal subjects of two users hash differently");

        assertEquals(0, reader.readRecent(user, today(), 40).read(), "unchanged entries are not read again");
    }

    @Test void olderConsentKeepsThinkingPatternsOnlyAndJourneyConsentRereadsForTopics() throws Exception {
        UUID user = user();
        UUID meeting = entry(user, MEETING, "NORMAL");
        consent(user, "v1");

        var thinkingOnly = reader.readRecent(user, today(), 40);
        assertEquals(1, thinkingOnly.read());
        assertEquals(0, thinkingOnly.topics());
        assertEquals(1, count("entry_pattern_signals where journal_entry_id=?", meeting));
        assertEquals(0, count("entry_topic_signals where user_id=?", user));
        assertEquals(1, count("entry_pattern_extractions where journal_entry_id=? and not topics_stored", meeting));
        assertEquals(0, reader.readRecent(user, today(), 40).read(), "no reread while consent stays at the older version");

        agreeLater(user, JourneyConsent.DOCUMENT_VERSION, "2099-01-01T00:00:00Z");
        var journey = reader.readRecent(user, today(), 40);
        assertEquals(1, journey.read(), "read again for topics");
        assertEquals(1, count("entry_pattern_extractions where journal_entry_id=?", meeting), "the earlier reading is replaced");
        assertEquals(1, count("entry_pattern_extractions where journal_entry_id=? and topics_stored", meeting));
        assertEquals(1, count("entry_pattern_signals where journal_entry_id=?", meeting));
        assertEquals(2, count("entry_topic_signals where journal_entry_id=?", meeting));
    }

    @Test void purgeAfterWithdrawalThenConsentAgainReadsTopicsAgain() throws Exception {
        UUID user = user();
        UUID run = entry(user, RUN, "NORMAL");
        consent(user, JourneyConsent.DOCUMENT_VERSION);
        reader.readRecent(user, today(), 40);
        assertEquals(1, count("entry_topic_signals where journal_entry_id=?", run));

        topics.purge(user);
        assertEquals(0, count("entry_topic_signals where user_id=?", user));
        assertEquals(1, reader.readRecent(user, today(), 40).read(), "entries are read again from the start");
        assertEquals(1, count("entry_topic_signals where journal_entry_id=?", run));
    }

    @Test void readsAtMostTheNightlyLimitNewestFirstAndOnlyWithinThirtyDays() throws Exception {
        UUID user = user();
        for (int i = 0; i < 3; i++) entry(user, RUN, "NORMAL");
        UUID old = entry(user, RUN, "NORMAL");
        jdbc.update("update journal_entries set local_date=? where id=?", today().minusDays(30), old);
        consent(user, JourneyConsent.DOCUMENT_VERSION);

        var first = reader.readRecent(user, today(), 2);
        assertEquals(2, first.read());
        assertTrue(first.more());
        var second = reader.readRecent(user, today(), 2);
        assertEquals(1, second.read());
        assertFalse(second.more());
        assertEquals(0, count("entry_pattern_extractions where journal_entry_id=?", old), "outside the 30-day window");
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private LocalDate today() { return LocalDate.now(ZONE); }

    private void consent(UUID user, String thinkingPatternsVersion) {
        users.decideConsent(user, "AI_PROCESSING", "v1", true);
        users.decideConsent(user, "THINKING_PATTERNS", thinkingPatternsVersion, true);
    }

    /** A later decision with an explicit time: decisions in the same millisecond have no defined order. */
    private void agreeLater(UUID user, String version, String at) {
        jdbc.update("""
                insert into user_consents(id,user_id,consent_type,document_version,granted,source,decided_at)
                values (?,?,'THINKING_PATTERNS',?,true,'SETTINGS',cast(? as timestamptz))
                """, UUID.randomUUID(), user, version, at);
    }

    private UUID entry(UUID user, String text, String risk) throws Exception {
        var content = mapper.readTree(mapper.writeValueAsString(Map.of("type", "doc", "content", List.of(
                Map.of("type", "paragraph", "content", List.of(Map.of("type", "text", "text", text)))))));
        UUID id = journal.create(user, new CreateJournalEntryCommand("Nhật ký thử", content, null,
                Instant.now().minus(1, ChronoUnit.DAYS), ZONE.getId(), null, null, null, null, null),
                "journey-" + UUID.randomUUID()).id();
        jdbc.update("update journal_entries set risk_level=? where id=?", risk, id);
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "journey-read-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',now(),now())
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(),
                encrypted.wrappedKey(), encrypted.keyVersion());
        users.createDefault(id, ZONE.getId(), "vi", "v1", "v1", Instant.now().minusSeconds(60));
        return id;
    }

    private int count(String where, Object... args) {
        return jdbc.queryForObject("select count(*) from " + where, Integer.class, args);
    }
}
