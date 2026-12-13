package com.mylog.insight;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.JourneyReadService;
import com.mylog.analysis.application.TopicDataStore;
import com.mylog.analysis.application.TopicGroupingService;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.insight.application.JourneyCardService;
import com.mylog.insight.application.JourneyJobStore;
import com.mylog.insight.application.JourneyNightlyService;
import com.mylog.insight.application.ThinkingPatternService;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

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
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Nightly journey job, its queue and the journey API (spec/15 §7.1, §7.4) on PostgreSQL. Synthetic data only. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.patterns.extractor=fake",
        "mylog.journey.embedding.provider=fake", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class JourneyNightlyIntegrationTest {
    static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    static final String MEETING = "Sáng họp với sếp, mệt quá. Mình lại tự trách.";
    static final String RUN = "Chiều đi chạy bộ thấy thoải mái hẳn.";

    @Autowired JourneyNightlyService nightly;
    @Autowired JourneyJobStore jobs;
    @Autowired JourneyReadService reader;
    @Autowired TopicGroupingService grouping;
    @Autowired TopicDataStore topics;
    @Autowired JourneyCardService cards;
    @Autowired ThinkingPatternService thinking;
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @Autowired MockMvc mvc;
    @MockitoBean VerificationDelivery delivery;

    @BeforeEach void emptyQueue() {
        jdbc.update("delete from ai_jobs where job_type='JOURNEY_NIGHTLY'");
    }

    @Test void onlyUsersWithWorkGetOneJobPerNight() throws Exception {
        UUID user = user();
        UUID entry = entry(user, MEETING, 3);
        consent(user);
        assertTrue(nightly.hasWork(user), "never ran and has entries");
        assertTrue(jobs.enqueue(user, today(), Instant.now()));
        assertFalse(jobs.enqueue(user, today(), Instant.now()), "one job per user and night");
        assertFalse(nightly.hasWork(user), "nothing changed since and no live card");

        jdbc.update("update journal_entries set updated_at=now() + interval '1 second' where id=?", entry);
        assertTrue(nightly.hasWork(user), "an edited entry");

        UUID older = user();
        entry(older, MEETING, 3);
        users.decideConsent(older, "AI_PROCESSING", "v1", true);
        users.decideConsent(older, "THINKING_PATTERNS", "v1", true);
        assertFalse(nightly.hasWork(older), "no journey consent and no topic data");
        assertFalse(nightly.hasWork(user()), "no consent at all");
    }

    @Test void aQueuedJobRunsOnceAndDeletesTopicDataBelowJourneyConsent() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        consent(user);
        reader.readRecent(user, today(), 40);
        grouping.run(user, today());
        assertTrue(topics.hasTopicData(user));
        users.decideConsent(user, "THINKING_PATTERNS", "v1", true);  // back to the older consent
        assertTrue(nightly.hasWork(user), "topic data left to delete");
        jobs.enqueue(user, today(), Instant.now());

        var job = jobs.claim("test-worker", Instant.now()).orElseThrow();
        assertEquals(user, job.userId());
        assertEquals(today(), job.date());
        assertNull(nightly.process(job));
        jobs.complete(job.jobId(), "test-worker", null, Instant.now());
        assertFalse(topics.hasTopicData(user));
        assertEquals("SUCCEEDED", jdbc.queryForObject("select status from ai_jobs where id=?", String.class, job.jobId()));
        assertTrue(jobs.claim("test-worker", Instant.now()).isEmpty());
    }

    @Test void lateJobsAreDroppedAndFailuresRetryLater() throws Exception {
        UUID user = user();
        consent(user);
        jobs.enqueue(user, today().minusDays(2), Instant.now().minus(2, ChronoUnit.DAYS));
        var stale = jobs.claim("w", Instant.now()).orElseThrow();
        assertEquals("STALE", nightly.process(stale));
        jobs.complete(stale.jobId(), "w", "STALE", Instant.now());
        assertEquals("FAILED", jdbc.queryForObject("select status from ai_jobs where id=?", String.class, stale.jobId()));

        jobs.enqueue(user, today(), Instant.now());
        var job = jobs.claim("w", Instant.now()).orElseThrow();
        jobs.complete(job.jobId(), "other-worker", null, Instant.now());
        assertEquals("PROCESSING", jdbc.queryForObject("select status from ai_jobs where id=?", String.class, job.jobId()),
                "only the lease holder completes");
        jobs.fail(job.jobId(), "w", Instant.now());
        var row = jdbc.queryForMap("select status, attempt, available_at > now() as later from ai_jobs where id=?", job.jobId());
        assertEquals("RETRY_WAIT", row.get("status"));
        assertEquals(1, row.get("attempt"));
        assertEquals(true, row.get("later"));
    }

    @Test void journeyScopeListsEveryCardTypeWithStatsPlanAndFollowUp() throws Exception {
        UUID user = user();
        meetingsAndRuns(user);
        consent(user);
        var run = nightly.run(user, today(), true);
        assertEquals("OK", run.status());
        assertEquals(1, run.cardsCreated());
        UUID card = jdbc.queryForObject("select id from pattern_recognitions where user_id=?", UUID.class, user);

        mvc.perform(get("/api/v1/patterns").with(as(user)))
                .andExpect(jsonPath("$.items.length()").value(0))
                .andExpect(jsonPath("$.consentScope").value("JOURNEY"));
        mvc.perform(get("/api/v1/patterns").param("scope", "journey").with(as(user)))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].type").value("EMOTION_LINK"))
                .andExpect(jsonPath("$.items[0].direction").value("NEG"))
                .andExpect(jsonPath("$.items[0].topicLabel").value("họp với sếp"))
                .andExpect(jsonPath("$.items[0].code").value("PROCRASTINATION_GUILT"))
                .andExpect(jsonPath("$.items[0].name").value("Một chuyện hay làm bạn nặng lòng"))
                .andExpect(jsonPath("$.items[0].stats.hits").value(5))
                .andExpect(jsonPath("$.items[0].stats.total").value(5))
                .andExpect(jsonPath("$.items[0].steps.length()").value(3))
                .andExpect(jsonPath("$.items[0].quotes.length()").value(2))
                .andExpect(jsonPath("$.items[0].progress").doesNotExist());
        mvc.perform(get("/api/v1/patterns").param("scope", "all").with(as(user))).andExpect(status().isBadRequest());

        String first = mvc.perform(post("/api/v1/patterns/" + card + ":start-plan").with(as(user)))
                .andExpect(jsonPath("$.created").value(true)).andReturn().getResponse().getContentAsString();
        mvc.perform(post("/api/v1/patterns/" + card + ":start-plan").with(as(user)))
                .andExpect(jsonPath("$.created").value(false))
                .andExpect(jsonPath("$.goalId").value(mapper.readTree(first).path("goalId").asText()));
        cards.run(user, today());
        mvc.perform(get("/api/v1/patterns").param("scope", "journey").with(as(user)))
                .andExpect(jsonPath("$.items[0].progress.verdict").value("CHUA_DU"))
                .andExpect(jsonPath("$.items[0].progress.before.hits").value(5))
                .andExpect(jsonPath("$.items[0].progress.final").value(false));

        UUID stranger = user();
        mvc.perform(get("/api/v1/patterns").param("scope", "journey").with(as(stranger)))
                .andExpect(jsonPath("$.items.length()").value(0))
                .andExpect(jsonPath("$.consentScope").value("NONE"));
        mvc.perform(post("/api/v1/patterns/" + card + ":start-plan").with(as(stranger))).andExpect(status().isNotFound());

        List<Map<String, Object>> export = thinking.exportAll(user);
        assertEquals("EMOTION_LINK", export.getFirst().get("type"));
        assertEquals("họp với sếp", export.getFirst().get("topicLabel"));
        assertFalse(export.getFirst().containsKey("quotes"), "no quotes in the export");
        assertEquals("CHUA_DU", export.getFirst().get("progressVerdict"));
    }

    @Test void theWeeklyGroupingDayIsFixedPerUser() {
        UUID user = UUID.randomUUID();
        LocalDate monday = LocalDate.of(2026, 12, 14);
        int days = 0;
        for (int i = 0; i < 7; i++) if (JourneyNightlyService.groupingDay(user, monday.plusDays(i))) days++;
        assertEquals(1, days);
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private void meetingsAndRuns(UUID user) throws Exception {
        for (int d : new int[]{27, 21, 15, 9, 3}) entry(user, MEETING, d);
        for (int d : new int[]{26, 19, 12, 6, 1}) entry(user, RUN, d);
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
                "nightly-" + UUID.randomUUID()).id();
        jdbc.update("update journal_entries set risk_level='NORMAL' where id=?", id);
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "journey-nightly-" + id + "@example.test";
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

    private static RequestPostProcessor as(UUID user) {
        return jwt().jwt(j -> j.subject(user.toString()));
    }
}
