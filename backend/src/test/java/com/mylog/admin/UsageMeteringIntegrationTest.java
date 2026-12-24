package com.mylog.admin;

import com.mylog.TestcontainersConfiguration;
import com.mylog.admin.application.AdminUsageService;
import com.mylog.admin.application.ApiUsageRecorder;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.AccountDataReset;
import com.mylog.user.application.AccountPurge;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-31: usage per user and the system status, on PostgreSQL. Synthetic data only. */
@Import({TestcontainersConfiguration.class, UsageMeteringIntegrationTest.FixedClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN",
        "mylog.usage.flush-delay-ms=3600000", "mylog.usage.ai-daily-token-limit=1000"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class UsageMeteringIntegrationTest {
    private static final Instant NOW = Instant.parse("2026-10-10T03:00:00Z");
    private static final LocalDate TODAY = LocalDate.parse("2026-10-10");

    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean @Primary Clock clockUsage() { return Clock.fixed(NOW, ZoneId.of("UTC")); }
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @Autowired ApiUsageRecorder recorder;
    @Autowired AdminUsageService usage;
    @Autowired AccountDataReset reset;
    @Autowired AccountPurge purge;
    @Autowired TransactionTemplate tx;
    @MockitoBean VerificationDelivery delivery;

    @BeforeEach void clean() {
        recorder.flush();
        jdbc.update("delete from api_usage_daily"); jdbc.update("delete from ai_usage_records"); jdbc.update("delete from ai_jobs");
    }

    @Test void countsSignedInRequestsOnly() throws Exception {
        UUID member = user();
        mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/safety/resources"));
        mvc.perform(get("/api/v1/me").with(as(member))).andExpect(status().isOk());
        mvc.perform(get("/api/v1/admin/usage").with(as(member))).andExpect(status().isForbidden());
        recorder.record(member, 429); recorder.record(member, 503);
        recorder.flush();
        mvc.perform(get("/api/v1/me").with(as(member)));
        recorder.flush();
        var row = jdbc.queryForMap("select * from api_usage_daily");
        assertEquals(member, row.get("user_id"));
        assertEquals(5L, row.get("requests"), "later flushes add to the same row");
        assertEquals(1L, row.get("server_errors")); assertEquals(1L, row.get("rate_limited"));
    }

    @Test void unknownAccountsAreDroppedInsteadOfBlockingTheRest() {
        UUID member = user();
        recorder.record(UUID.randomUUID(), 200); recorder.record(member, 200);
        recorder.flush();
        assertEquals(1, count("api_usage_daily")); assertEquals(1, count("api_usage_daily where user_id=?", member));
    }

    @Test void overviewAddsUpDaysOperationsAndRanksUsers() throws Exception {
        UUID admin = user(), heavy = user(), busy = user();
        jdbc.update("update users set plan_tier='PRO' where id=?", heavy);
        requests(busy, TODAY, 50, 2, 7); requests(heavy, TODAY.minusDays(1), 10, 0, 0);
        requests(busy, TODAY.minusDays(7), 900, 0, 0);
        ai(heavy, "COMPANION_TURN", 100, 50, "0.020000", NOW); ai(heavy, "PATTERN_EXTRACTION", 10, 5, "0.001000", NOW.minus(Duration.ofDays(6)));
        ai(null, "TOPIC_GROUPING", 1, 1, "0.000100", NOW);

        mvc.perform(get("/api/v1/admin/usage").with(as(admin, "usage:read"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value("2026-10-04")).andExpect(jsonPath("$.to").value("2026-10-10"))
                .andExpect(jsonPath("$.daily.length()").value(7))
                .andExpect(jsonPath("$.daily[1].requests").value(0))
                .andExpect(jsonPath("$.daily[0].aiCalls").value(1))
                .andExpect(jsonPath("$.totals.requests").value(60)).andExpect(jsonPath("$.totals.serverErrors").value(2))
                .andExpect(jsonPath("$.totals.rateLimited").value(7)).andExpect(jsonPath("$.totals.aiCalls").value(3))
                .andExpect(jsonPath("$.totals.tokens").value(167)).andExpect(jsonPath("$.totals.estimatedCostUsd").value(0.0211))
                .andExpect(jsonPath("$.operations[0].operation").value("COMPANION_TURN"))
                .andExpect(jsonPath("$.topUsers.length()").value(2))
                .andExpect(jsonPath("$.topUsers[0].userId").value(heavy.toString()))
                .andExpect(jsonPath("$.topUsers[0].effectivePlan").value("PRO"));
        mvc.perform(get("/api/v1/admin/usage?days=30&sort=requests").with(as(admin, "usage:read")))
                .andExpect(jsonPath("$.totals.requests").value(960)).andExpect(jsonPath("$.daily.length()").value(30))
                .andExpect(jsonPath("$.topUsers[0].userId").value(busy.toString()));
        for (String sort : new String[] {"aiCalls", "rateLimited"})
            mvc.perform(get("/api/v1/admin/usage?sort=" + sort).with(as(admin, "usage:read"))).andExpect(status().isOk());
        for (String bad : new String[] {"days=8", "sort=email"})
            mvc.perform(get("/api/v1/admin/usage?" + bad).with(as(admin, "usage:read"))).andExpect(status().isBadRequest());
        assertEquals(0, count("audit_logs where action='USER_USAGE_READ' and actor_user_id=?", admin));
    }

    @Test void openingOnePersonIsPermissionCheckedAndAudited() throws Exception {
        UUID admin = user(), member = user(), other = user();
        requests(member, TODAY, 4, 0, 0); requests(other, TODAY, 99, 0, 0);
        String url = "/api/v1/admin/users/" + member + "/usage";
        mvc.perform(get(url)).andExpect(status().isUnauthorized());
        mvc.perform(get(url).with(as(admin, "admin:dashboard", "users:read-metadata"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users/{id}/usage", UUID.randomUUID()).with(as(admin, "usage:read"))).andExpect(status().isNotFound());
        assertEquals(0, count("audit_logs where action='USER_USAGE_READ' and actor_user_id=?", admin));
        mvc.perform(get(url).with(as(admin, "usage:read"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.totals.requests").value(4));
        assertEquals(1, count("audit_logs where action='USER_USAGE_READ' and actor_type='ADMIN' and target_id=? and actor_user_id=?", member, admin));
        assertEquals(1, count("role_permissions rp join roles r on r.id=rp.role_id join permissions p on p.id=rp.permission_id"
                + " where r.code='SYSTEM_ADMIN' and p.code='usage:read'"));
    }

    @Test void retentionResetAndDeletionRemoveTheRightRows() {
        UUID member = user(), other = user();
        for (UUID id : new UUID[] {member, other}) {
            requests(id, TODAY, 1, 0, 0); requests(id, TODAY.minusDays(90), 1, 0, 0); requests(id, TODAY.minusDays(91), 1, 0, 0);
            ai(id, "COMPANION_TURN", 1, 1, "0", NOW); ai(id, "COMPANION_TURN", 1, 1, "0", NOW.minus(Duration.ofDays(91)));
        }
        usage.purgeExpired();
        assertEquals(4, count("api_usage_daily")); assertEquals(2, count("ai_usage_records"));

        tx.executeWithoutResult(s -> { reset.lock(member); reset.reset(member, NOW); });
        assertEquals(0, count("api_usage_daily where user_id=?", member)); assertEquals(0, count("ai_usage_records where user_id=?", member));
        assertEquals(2, count("api_usage_daily where user_id=?", other)); assertEquals(1, count("ai_usage_records where user_id=?", other));

        jdbc.update("update users set status='DELETION_PENDING' where id=?", other);
        tx.executeWithoutResult(s -> purge.purge(other));
        assertEquals(0, count("api_usage_daily")); assertEquals(0, count("ai_usage_records"));
    }

    @Test void systemStatusReadsFailuresQueueLimitAndErrors() throws Exception {
        UUID admin = user();
        mvc.perform(get("/api/v1/admin/system-status").with(as(admin, "usage:read"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/system-status").with(as(admin, "admin:dashboard"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.ai.level").value("OK")).andExpect(jsonPath("$.queue.oldestWaitSeconds").value(0))
                .andExpect(jsonPath("$.aiLimit.limitTokens").value(1000)).andExpect(jsonPath("$.aiLimit.resetsAt").value("2026-10-11T00:00:00Z"));

        requests(admin, TODAY, 100, 5, 0);
        ai(admin, "COMPANION_TURN", 700, 100, "0", NOW);
        job(admin, "DEAD", "PROVIDER_UNAVAILABLE", NOW.minusSeconds(600));
        job(admin, "DEAD", "PROVIDER_UNAVAILABLE", NOW.minusSeconds(7200));
        job(admin, "PENDING", null, NOW.minusSeconds(1200));
        job(admin, "PENDING", null, NOW.plusSeconds(1200));
        mvc.perform(get("/api/v1/admin/system-status").with(as(admin, "admin:dashboard")))
                .andExpect(jsonPath("$.ai.level").value("ATTENTION")).andExpect(jsonPath("$.ai.failedCalls").value(1))
                .andExpect(jsonPath("$.queue.level").value("ATTENTION")).andExpect(jsonPath("$.queue.waiting").value(1))
                .andExpect(jsonPath("$.queue.oldestWaitSeconds").value(1200))
                .andExpect(jsonPath("$.aiLimit.level").value("ATTENTION")).andExpect(jsonPath("$.aiLimit.usedTokens").value(800))
                .andExpect(jsonPath("$.api.level").value("PROBLEM")).andExpect(jsonPath("$.api.serverErrors").value(5));
    }

    private void requests(UUID user, LocalDate day, int requests, int errors, int limited) {
        jdbc.update("insert into api_usage_daily values (?,?,?,?,?)", user, java.sql.Date.valueOf(day), requests, errors, limited);
    }
    private void ai(UUID user, String operation, int input, int output, String cost, Instant at) {
        jdbc.update("""
                insert into ai_usage_records(id,user_id,provider,model,operation,input_tokens,output_tokens,estimated_cost_usd,
                    latency_ms,request_status,created_at) values (?,?,'fake','fake-model',?,?,?,?,1,'SUCCEEDED',?)
                """, UUID.randomUUID(), user, operation, input, output, new BigDecimal(cost), Timestamp.from(at));
    }
    private void job(UUID user, String status, String error, Instant at) {
        jdbc.update("""
                insert into ai_jobs(id,job_type,aggregate_type,aggregate_id,user_id,status,max_attempts,available_at,
                    idempotency_key,payload,payload_version,last_error_code,created_at,finished_at)
                values (?,'JOURNAL_ANALYSIS','JOURNAL_ENTRY',?,?,?,5,?,?,'{}',1,?,?,?)
                """, UUID.randomUUID(), UUID.randomUUID(), user, status, Timestamp.from(at), UUID.randomUUID().toString(),
                error, Timestamp.from(at), "DEAD".equals(status) ? Timestamp.from(at) : null);
    }
    private int count(String from, Object... args) {
        return jdbc.queryForObject("select count(*) from " + from, Integer.class, args);
    }
    private static RequestPostProcessor as(UUID user, String... authorities) {
        return jwt().jwt(j -> j.subject(user.toString())).authorities(Arrays.stream(authorities)
                .<GrantedAuthority>map(SimpleGrantedAuthority::new).toList());
    }
    private UUID user() {
        UUID id = UUID.randomUUID(); String email = "usage-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), Timestamp.from(NOW), Timestamp.from(NOW));
        profiles.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", NOW);
        return id;
    }
}
