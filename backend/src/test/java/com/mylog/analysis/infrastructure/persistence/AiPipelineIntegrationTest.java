package com.mylog.analysis.infrastructure.persistence;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.journal.application.command.UpdateJournalEntryCommand;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.outbox.OutboxWorker;
import com.mylog.safety.application.RiskClassifier;
import com.mylog.safety.application.RiskLevel;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"mylog.identity.enabled=true", "mylog.jobs.enabled=true",
        "mylog.ai.fake-enabled=true", "mylog.ai.provider=none", "mylog.jobs.poll-delay-ms=600000",
        "spring.mail.host=localhost", "MYLOG_MAIL_FROM=noreply@mylog.local",
        "logging.level.root=WARN"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class AiPipelineIntegrationTest {
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired OutboxWorker outbox;
    @Autowired AiJobWorker jobs;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Value("${local.server.port}") int port;
    @MockitoBean RiskClassifier classifier;
    @MockitoBean VerificationDelivery delivery;

    @Test
    @EnabledIfEnvironmentVariable(named = "MYLOG_EMOTION_LOCAL_E2E", matches = "true")
    void syntheticJournalThroughLocalOnnxService() throws Exception {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = mvc.perform(post("/api/v1/journal-entries")
                        .with(jwt().jwt(jwt -> jwt.subject(owner.toString())))
                        .header("Idempotency-Key", "emotion-e2e-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Synthetic journal test","timezone":"Asia/Ho_Chi_Minh",
                                 "moodCode":"happy","moodScore":8,
                                 "contentJson":{"type":"doc","content":[{"type":"paragraph","content":[
                                  {"type":"text","text":"I got the job! I was so happy I couldn't stop smiling all afternoon."}]}]}}
                                """))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.analysisStatus").value("PENDING"))
                .andReturn().getResponse();
        UUID entry = UUID.fromString(mapper.readTree(created.getContentAsString()).get("id").asText());
        outbox.poll();
        jobs.poll();
        assertEquals("SUCCEEDED", jdbc.queryForObject("select status from ai_jobs where aggregate_id=?", String.class, entry));
        assertEquals("xlmr-v2-int8", jdbc.queryForObject("""
                select emotion_model_version from ai_analyses
                where journal_entry_id=? and status='SUCCEEDED'
                """, String.class, entry));
        mvc.perform(get("/api/v1/journal-entries/{id}/analysis", entry)
                        .with(jwt().jwt(jwt -> jwt.subject(owner.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ANALYZED"))
                .andExpect(jsonPath("$.emotions", org.hamcrest.Matchers.hasItem("JOY")))
                .andExpect(jsonPath("$.reflection").isNotEmpty());
        if ("true".equals(System.getenv("MYLOG_EMOTION_LOCAL_WEB_E2E"))) {
            verifyWebPanel(owner);
        }
    }

    private void verifyWebPanel(UUID owner) throws Exception {
        String password = "Synthetic!" + UUID.randomUUID();
        jdbc.update("update users set password_hash=? where id=?", new BCryptPasswordEncoder(12).encode(password), owner);
        users.completeOnboarding(owner, users.get(owner).version());
        var webLog = Path.of("target", "local-emotion-web.log").toAbsolutePath().toFile();
        var web = new ProcessBuilder("node", "tests/local-emotion-smoke.cjs")
                .directory(Path.of("..", "front-end", "my-app-web").toFile())
                .redirectErrorStream(true).redirectOutput(webLog);
        web.environment().put("MYLOG_BACKEND_URL", "http://127.0.0.1:" + port);
        web.environment().put("MYLOG_E2E_EMAIL", "m3-" + owner + "@example.test");
        web.environment().put("MYLOG_E2E_PASSWORD", password);
        var process = web.start();
        try {
            assertTrue(process.waitFor(150, TimeUnit.SECONDS), "Local web smoke test timed out");
            assertEquals(0, process.exitValue(), "Local web smoke test failed; see " + webLog);
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }

    @Test void approvedPolicyAndConsentProduceEncryptedOwnerScopedReflection() throws Exception {
        UUID owner = user();
        UUID stranger = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("A private synthetic day"), "m3-create-" + UUID.randomUUID());
        assertEquals("PENDING", created.analysisStatus());
        outbox.poll();
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_jobs where aggregate_id=?", Integer.class, created.id()));
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=? and status='SUCCEEDED'", Integer.class, created.id()));
        byte[] encrypted = jdbc.queryForObject("select encrypted_output from ai_analyses where journal_entry_id=?", byte[].class, created.id());
        assertFalse(new String(encrypted, StandardCharsets.UTF_8).contains("suy ngẫm"));
        mvc.perform(get("/api/v1/journal-entries/{id}/analysis", created.id())
                .with(jwt().jwt(jwt -> jwt.subject(owner.toString()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ANALYZED"))
                .andExpect(jsonPath("$.reflection").isNotEmpty());
        mvc.perform(get("/api/v1/journal-entries/{id}/analysis", created.id())
                .with(jwt().jwt(jwt -> jwt.subject(stranger.toString()))))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/journal-entries/{id}/analysis", created.id()))
                .andExpect(status().isUnauthorized());
    }

    @Test void changedContentCannotActivateOldJob() {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("First synthetic version"), "m3-create-" + UUID.randomUUID());
        outbox.poll();
        var updated = journal.update(owner, created.id(), new UpdateJournalEntryCommand(
                "Second synthetic version", null, null, null, null, null, null, null, null, null), created.version());
        jobs.poll();
        assertEquals("ANALYSIS_OUTDATED", journal.get(owner, created.id()).analysisStatus());
        assertEquals(0, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=? and status='SUCCEEDED'", Integer.class, created.id()));
        outbox.poll();
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
        assertEquals(updated.contentVersion(), jdbc.queryForObject("select content_version from ai_analyses where id=(select latest_analysis_id from journal_entries where id=?)", Integer.class, created.id()));
    }

    @Test void consentIsCheckedAtExecutionAndRetryAfterGrantIsRateLimited() throws Exception {
        UUID owner = user();
        approve(owner);
        var created = journal.create(owner, command("Synthetic consent check"), "m3-create-" + UUID.randomUUID());
        outbox.poll();
        jobs.poll();
        assertEquals("NOT_REQUESTED", journal.get(owner, created.id()).analysisStatus());
        assertEquals(0, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=?", Integer.class, created.id()));
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        mvc.perform(post("/api/v1/journal-entries/{id}/analysis:retry", created.id())
                .with(jwt().jwt(jwt -> jwt.subject(owner.toString()))))
                .andExpect(status().isTooManyRequests());
        jdbc.update("update ai_jobs set finished_at=? where aggregate_id=?",
                Timestamp.from(Instant.now().minusSeconds(61)), created.id());
        mvc.perform(post("/api/v1/journal-entries/{id}/analysis:retry", created.id())
                .with(jwt().jwt(jwt -> jwt.subject(owner.toString()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING"));
        assertEquals("PENDING", jdbc.queryForObject("select status from ai_jobs where aggregate_id=?", String.class, created.id()));
        jobs.poll();
        assertEquals("SUCCEEDED", jdbc.queryForObject("select status from ai_jobs where aggregate_id=?", String.class, created.id()));
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
    }

    @Test void consentWithdrawalAfterQueueBlocksFutureAnalysis() {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("Synthetic withdrawn consent"),
                "m8-withdraw-" + UUID.randomUUID());
        outbox.poll();
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_jobs where aggregate_id=?", Integer.class, created.id()));
        users.decideConsent(owner, "AI_PROCESSING", "v1", false);
        jobs.poll();
        assertEquals("FAILED", jdbc.queryForObject("select status from ai_jobs where aggregate_id=?", String.class, created.id()));
        assertEquals("CONSENT_REQUIRED", jdbc.queryForObject("select last_error_code from ai_jobs where aggregate_id=?", String.class, created.id()));
        assertEquals(0, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=?", Integer.class, created.id()));
    }

    @Test void parallelPollsKeepOneJobAndOneActiveAnalysis() {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("Synthetic parallel workers"), "m3-create-" + UUID.randomUUID());
        CompletableFuture.allOf(CompletableFuture.runAsync(outbox::poll),
                CompletableFuture.runAsync(outbox::poll)).join();
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_jobs where aggregate_id=?", Integer.class, created.id()));
        CompletableFuture.allOf(CompletableFuture.runAsync(jobs::poll),
                CompletableFuture.runAsync(jobs::poll)).join();
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=? and status='SUCCEEDED'", Integer.class, created.id()));
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
    }

    @Test void safetyRescreenCanQueueAfterClassifierAndPolicyBecomeAvailable() {
        UUID owner = user();
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("Synthetic rescreen"), "m3-create-" + UUID.randomUUID());
        assertEquals("BLOCKED_BY_SAFETY", created.analysisStatus());
        approve(owner);
        outbox.poll();
        assertEquals(1, jdbc.queryForObject("select count(*) from outbox_events where aggregate_id=? and event_type='SafetyRescreenRequested' and status='PUBLISHED'", Integer.class, created.id()));
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_jobs where aggregate_id=?", Integer.class, created.id()));
    }

    @Test void entryStoppedByAPolicyChangeIsAnalyzedUnderTheNextPolicy() {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        UUID entry = journal.create(owner, command("Synthetic policy change"), "uc28-" + UUID.randomUUID()).id();
        outbox.poll();
        retirePolicies();
        jobs.poll();
        assertEquals("BLOCKED_BY_SAFETY", journal.get(owner, entry).analysisStatus());
        assertEquals("POLICY_BLOCKED", jdbc.queryForObject("select last_error_code from ai_jobs where aggregate_id=?", String.class, entry));
        outbox.poll();
        assertEquals("BLOCKED_BY_SAFETY", journal.get(owner, entry).analysisStatus());

        // Screened again before the worker marked the old job as stopped: the event waits instead of being lost.
        approve(owner);
        jdbc.update("update ai_jobs set status='PROCESSING', lease_expires_at=now()+interval '5 minutes' where aggregate_id=?", entry);
        dueNow(entry);
        outbox.poll();
        assertEquals("PENDING", journal.get(owner, entry).analysisStatus());
        assertEquals("PROCESSING", jdbc.queryForObject("select status from ai_jobs where aggregate_id=?", String.class, entry));
        jdbc.update("update ai_jobs set status='FAILED', lease_expires_at=null where aggregate_id=?", entry);
        dueNow(entry);
        outbox.poll();
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, entry).analysisStatus());
        assertEquals(List.of("SUCCEEDED"), jdbc.queryForList("select status from ai_jobs where aggregate_id=?", String.class, entry));
        assertEquals(0, jdbc.queryForObject("select count(*) from outbox_events where aggregate_id=? and status<>'PUBLISHED'", Integer.class, entry));
    }

    @Test void retryAfterAPolicyChangeScreensTheEntryAgain() throws Exception {
        UUID owner = user();
        approve(owner);
        UUID withoutConsent = journal.create(owner, command("Synthetic consent later"), "retry-" + UUID.randomUUID()).id();
        outbox.poll();
        jobs.poll();
        assertEquals("NOT_REQUESTED", journal.get(owner, withoutConsent).analysisStatus());
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        UUID failed = failedEntry(owner), risky = failedEntry(owner), undecided = failedEntry(owner);

        // A new policy: the entries passed under the old one.
        approve(owner);
        for (UUID entry : List.of(withoutConsent, failed)) {
            retry(owner, entry, 200, "PENDING");
            outbox.poll();
            jobs.poll();
            assertEquals("ANALYZED", journal.get(owner, entry).analysisStatus());
            assertEquals(List.of("SUCCEEDED"), jdbc.queryForList("select status from ai_jobs where aggregate_id=?", String.class, entry));
        }

        // Without a policy the entry waits, and is analyzed once one is approved.
        retirePolicies();
        retry(owner, undecided, 200, "BLOCKED_BY_SAFETY");
        approve(owner);
        outbox.poll();
        outbox.poll();
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, undecided).analysisStatus());

        // The new screening counts, not the old permission.
        when(classifier.classify(anyString())).thenReturn(Optional.of(new RiskClassifier.Classification(
                "synthetic-test", "v1", RiskLevel.HIGH, new BigDecimal("0.99"))));
        retry(owner, risky, 200, "BLOCKED_BY_SAFETY");
        assertEquals("HIGH", journal.get(owner, risky).riskLevel());
        outbox.poll();
        jobs.poll();
        assertEquals("DEAD", jdbc.queryForObject("select status from ai_jobs where aggregate_id=?", String.class, risky));
        retry(owner, risky, 409, null);
    }

    /** An entry whose analysis was allowed but ran out of attempts just now. */
    private UUID failedEntry(UUID owner) {
        UUID entry = journal.create(owner, command("Synthetic failure"), "retry-" + UUID.randomUUID()).id();
        outbox.poll();
        jdbc.update("update ai_jobs set status='DEAD', last_error_code='PROVIDER_UNAVAILABLE', finished_at=now() where aggregate_id=?", entry);
        jdbc.update("update journal_entries set analysis_status='ANALYSIS_FAILED' where id=?", entry);
        return entry;
    }

    private void retry(UUID owner, UUID entry, int expected, String analysisStatus) throws Exception {
        var result = mvc.perform(post("/api/v1/journal-entries/{id}/analysis:retry", entry)
                .with(jwt().jwt(jwt -> jwt.subject(owner.toString())))).andExpect(status().is(expected));
        if (analysisStatus != null) result.andExpect(jsonPath("$.status").value(analysisStatus));
    }

    private void dueNow(UUID entry) {
        jdbc.update("update outbox_events set available_at=now()-interval '1 second' where aggregate_id=? and status='FAILED'", entry);
    }

    @Test void expiredLeasesAreReclaimedWithoutLosingJournal() {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("Synthetic lease recovery"), "m3-create-" + UUID.randomUUID());
        jdbc.update("""
                update outbox_events set status='PROCESSING', locked_by='crashed-worker',
                    locked_at=?, lease_expires_at=? where aggregate_id=?
                """, Timestamp.from(Instant.now().minusSeconds(120)),
                Timestamp.from(Instant.now().minusSeconds(60)), created.id());
        outbox.poll();
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_jobs where aggregate_id=?", Integer.class, created.id()));
        jdbc.update("""
                update ai_jobs set status='PROCESSING', locked_by='crashed-worker',
                    locked_at=?, lease_expires_at=? where aggregate_id=?
                """, Timestamp.from(Instant.now().minusSeconds(120)),
                Timestamp.from(Instant.now().minusSeconds(60)), created.id());
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
    }

    @Test void editingAnAnalyzedEntryInvalidatesOldResult() {
        UUID owner = user();
        approve(owner);
        users.decideConsent(owner, "AI_PROCESSING", "v1", true);
        var created = journal.create(owner, command("Synthetic old result"), "m3-create-" + UUID.randomUUID());
        outbox.poll();
        jobs.poll();
        var analyzed = journal.get(owner, created.id());
        assertEquals("ANALYZED", analyzed.analysisStatus());
        journal.update(owner, created.id(), new UpdateJournalEntryCommand(
                "Synthetic edited result", null, null, null, null, null, null, null, null, null), analyzed.version());
        assertNull(jdbc.queryForObject("select latest_analysis_id from journal_entries where id=?", UUID.class, created.id()));
        outbox.poll();
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=? and status='STALE'", Integer.class, created.id()));
        jobs.poll();
        assertEquals("ANALYZED", journal.get(owner, created.id()).analysisStatus());
        assertEquals(1, jdbc.queryForObject("select count(*) from ai_analyses where journal_entry_id=? and status='SUCCEEDED'", Integer.class, created.id()));
    }

    private void retirePolicies() {
        jdbc.update("update safety_policy_versions set status='RETIRED' where status='APPROVED'");
    }

    /** Only one policy can be approved at a time, so this replaces the one of an earlier test. */
    private void approve(UUID approver) {
        retirePolicies();
        Instant now = Instant.now();
        String config = """
                {"allowOrdinaryAnalysis":true,"ruleVersion":"m2-curated-draft-v1",
                 "classifierProvider":"synthetic-test","classifierVersion":"v1","minConfidence":0.9}
                """;
        jdbc.update("""
                insert into safety_policy_versions(id,version,status,config,approved_by,approved_at,
                    effective_from,created_at)
                values (?,?,'APPROVED',cast(? as jsonb),?,?,?,?)
                """, UUID.randomUUID(), "m3-" + UUID.randomUUID().toString().substring(0, 12), config, approver,
                Timestamp.from(now.minusSeconds(2)), Timestamp.from(now.minusSeconds(2)), Timestamp.from(now));
        when(classifier.classify(anyString())).thenReturn(Optional.of(new RiskClassifier.Classification(
                "synthetic-test", "v1", RiskLevel.NORMAL, new BigDecimal("0.99"))));
    }

    private CreateJournalEntryCommand command(String title) {
        var content = mapper.readTree("""
                {"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"A calm synthetic day"}]}]}
                """);
        return new CreateJournalEntryCommand(title, content, null, Instant.now(), "Asia/Ho_Chi_Minh",
                "calm", BigDecimal.valueOf(7), null, null, null);
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "m3-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        Instant now = Instant.now();
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(),
                encrypted.wrappedKey(), encrypted.keyVersion(), Timestamp.from(now), Timestamp.from(now));
        users.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", now);
        return id;
    }
}
