package com.mylog.insight;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.JourneyReadService;
import com.mylog.analysis.application.TopicGroupingService;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.insight.application.JourneyCardService;
import com.mylog.insight.application.ThinkingPatternService;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.selfcare.application.SelfCareService;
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
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Journey cards (B3–B6) end to end with the fake reader, grouping and FADED provider on PostgreSQL. Synthetic data. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.patterns.extractor=fake",
        "mylog.journey.embedding.provider=fake", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class JourneyCardIntegrationTest {
    static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    static final String MEETING = "Sáng họp với sếp, mệt quá. Mình lại tự trách.";
    static final String RUN = "Chiều đi chạy bộ thấy thoải mái hẳn.";

    @Autowired JourneyReadService reader;
    @Autowired TopicGroupingService grouping;
    @Autowired JourneyCardService cards;
    @Autowired ThinkingPatternService thinking;
    @Autowired SelfCareService selfCare;
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @MockitoBean VerificationDelivery delivery;

    @Test void negativeTopicWithRecurringThoughtBecomesOneEncryptedCardWithEvidence() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        consent(user);
        prepare(user);

        var summary = cards.run(user, today());
        assertEquals("OK", summary.status());
        assertEquals(1, summary.created());
        var card = jdbc.queryForMap("select * from pattern_recognitions where user_id=?", user);
        assertEquals("EMOTION_LINK", card.get("card_type"));
        assertEquals("NEG", card.get("direction"));
        assertEquals("PROCRASTINATION_GUILT", card.get("pattern_code"), "the thought upgrades the emotion card");
        assertEquals(5, card.get("hit_count"));
        assertEquals("ACTIVE", card.get("status"));
        byte[] label = (byte[]) card.get("encrypted_topic_label");
        assertFalse(new String(label, StandardCharsets.UTF_8).contains("họp"), "topic label encrypted");
        assertEquals("họp với sếp", cipher.decrypt("pattern_recognitions.topic_label", user, (UUID) card.get("id"),
                new SensitiveDataCipher.Encrypted(label, (byte[]) card.get("topic_label_iv"),
                        (byte[]) card.get("topic_label_wrapped_key"), (String) card.get("topic_label_key_version"))));
        String narrative = cipher.decrypt("pattern_recognitions.narrative", user, (UUID) card.get("id"),
                new SensitiveDataCipher.Encrypted((byte[]) card.get("encrypted_narrative"), (byte[]) card.get("narrative_iv"),
                        (byte[]) card.get("narrative_wrapped_key"), (String) card.get("narrative_key_version")));
        assertTrue(narrative.startsWith("Trong 30 ngày qua, bạn nhắc tới \"họp với sếp\" 5 lần, và 5 lần"));
        assertTrue(narrative.endsWith("?"));
        assertEquals(5, count("pattern_recognition_topic_evidence where recognition_id=?", card.get("id")));
        assertEquals(2, count("pattern_recognition_evidence where recognition_id=? and shown_as_quote", card.get("id")),
                "two thought quotes, newest first");

        var again = cards.run(user, today());
        assertEquals(0, again.created(), "one new card every 7 days");
        assertEquals(1, again.updated());
        assertEquals(1, count("pattern_recognitions where user_id=?", user), "the thinking card is not shown twice");
    }

    @Test void manualRefreshUsesJourneyRulesWithoutProvider() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        consent(user);
        prepare(user);
        int providerCalls = count("ai_usage_records where operation='FADED_CHECK'");
        assertEquals(List.of(), thinking.refresh(user), "the 06 list shows thinking cards only until scope=journey");
        assertEquals(1, count("pattern_recognitions where user_id=? and card_type='EMOTION_LINK'", user));
        assertEquals(providerCalls, count("ai_usage_records where operation='FADED_CHECK'"));
    }

    @Test void aHighRiskEntryRemovesEveryCard() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        consent(user);
        prepare(user);
        cards.run(user, today());
        UUID risky = entry(user, "Một ngày bình thường.", 2);
        jdbc.update("update journal_entries set risk_level='HIGH' where id=?", risky);

        var summary = cards.run(user, today());
        assertEquals("SAFETY_BLOCKED", summary.status());
        assertEquals(0, count("pattern_recognitions where user_id=? and status='ACTIVE'", user));
    }

    @Test void aPlanIsFollowedUpEveryNight() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        consent(user);
        prepare(user);
        cards.run(user, today());
        UUID card = jdbc.queryForObject("select id from pattern_recognitions where user_id=?", UUID.class, user);
        var goal = selfCare.createGoal(user, "MINDFULNESS", "Thử từng bước", "Tuần 1.", today(), today().plusDays(20));
        jdbc.update("update pattern_recognitions set plan_goal_id=?, plan_started_at=? where id=?", goal.id(),
                Timestamp.from(Instant.now()), card);

        var summary = cards.run(user, today());
        assertEquals(1, summary.followUps());
        var progress = jdbc.queryForMap("select * from pattern_recognition_progress where recognition_id=?", card);
        assertEquals("CHUA_DU", progress.get("verdict"), "no entry since the plan started");
        assertEquals(5, progress.get("before_hits"));
        assertEquals(5, progress.get("before_total"));
        assertEquals(false, progress.get("final"));
    }

    @Test void aQuietRoutineIsCheckedOnceAndBecomesAFadedCard() throws Exception {
        UUID user = user();
        for (int d : new int[]{80, 70, 60, 50}) entry(user, RUN, d);
        for (int d : new int[]{25, 20, 15, 10, 5, 1}) entry(user, "Hôm nay làm báo cáo cả ngày.", d);
        consent(user);
        for (int back : new int[]{60, 50, 0}) reader.readRecent(user, today().minusDays(back), 40);
        assertEquals("OK", grouping.run(user, today()).status());

        var summary = cards.run(user, today());
        assertEquals(1, summary.fadedChecks());
        assertEquals(1, summary.created());
        var card = jdbc.queryForMap("select card_type, silence_days, pattern_code from pattern_recognitions where user_id=?", user);
        assertEquals("FADED", card.get("card_type"));
        assertEquals(50, card.get("silence_days"));
        var check = jdbc.queryForMap("select kind, still_mentioned, prompt_version from faded_checks where user_id=?", user);
        assertEquals("ROUTINE", check.get("kind"));
        assertEquals(false, check.get("still_mentioned"));
        assertEquals(1, count("ai_usage_records where operation='FADED_CHECK' and provider='fake'"
                + " and created_at > now() - interval '1 minute'"));

        assertEquals(0, cards.run(user, today()).fadedChecks(), "the answer is kept for 7 days");
    }

    @Test void withoutJourneyConsentNothingHappens() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        users.decideConsent(user, "AI_PROCESSING", "v1", true);
        users.decideConsent(user, "THINKING_PATTERNS", "v1", true);
        assertEquals("CONSENT_REQUIRED", cards.run(user, today()).status());
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private void meetingsAndRuns(UUID user) throws Exception {
        for (int d : new int[]{27, 21, 15, 9, 3}) entry(user, MEETING, d);
        for (int d : new int[]{26, 19, 12, 6, 1}) entry(user, RUN, d);
    }

    private void prepare(UUID user) {
        reader.readRecent(user, today(), 40);
        assertEquals("OK", grouping.run(user, today()).status());
    }

    private LocalDate today() { return LocalDate.now(ZONE); }

    private void consent(UUID user) {
        users.decideConsent(user, "AI_PROCESSING", "v1", true);
        users.decideConsent(user, "THINKING_PATTERNS", JourneyConsent.DOCUMENT_VERSION, true);
    }

    private UUID entry(UUID user, String text, int daysAgo) throws Exception {
        var content = mapper.readTree(mapper.writeValueAsString(Map.of("type", "doc", "content", List.of(
                Map.of("type", "paragraph", "content", List.of(Map.of("type", "text", "text", text)))))));
        UUID id = journal.create(user, new CreateJournalEntryCommand("Nhật ký thử", content, null,
                Instant.now().minus(daysAgo, ChronoUnit.DAYS), ZONE.getId(), null, null, null, null, null),
                "cards-" + UUID.randomUUID()).id();
        jdbc.update("update journal_entries set risk_level='NORMAL' where id=?", id);
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "journey-cards-" + id + "@example.test";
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
