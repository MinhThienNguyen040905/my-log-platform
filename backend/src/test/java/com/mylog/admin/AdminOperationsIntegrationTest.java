package com.mylog.admin;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.UUID;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-24 lookup and history, UC-25 work other than AI jobs, on PostgreSQL. Synthetic data only. */
@Import({TestcontainersConfiguration.class, AdminOperationsIntegrationTest.FixedClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN", "mylog.app-profile=api"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class AdminOperationsIntegrationTest {
    private static final Instant NOW = Instant.parse("2026-10-10T03:00:00Z");
    private static final String JOBS = "/api/v1/admin/system-jobs";

    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean @Primary Clock clockAdminOperations() { return Clock.fixed(NOW, ZoneId.of("UTC")); }
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @MockitoBean VerificationDelivery delivery;

    @BeforeEach void clean() {
        for (String table : new String[] {"export_requests", "reports", "deletion_requests", "outbox_events", "asset_deletion_queue", "audit_logs"})
            jdbc.update("delete from " + table);
    }

    @Test void lookupNeedsTheExactEmailNeverReturnsItAndIsAlwaysAudited() throws Exception {
        UUID admin = user("admin-" + UUID.randomUUID() + "@example.test");
        String email = "Member-" + UUID.randomUUID() + "@example.test";
        UUID member = user(email.toLowerCase());
        mvc.perform(post("/api/v1/admin/users:lookup").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"a@example.test\"}"))
                .andExpect(status().isUnauthorized());
        lookup(admin, email, "jobs:read").andExpect(status().isForbidden());
        lookup(admin, "not-an-email", "users:read-metadata").andExpect(status().isBadRequest());
        assertEquals(0, count("audit_logs"));

        lookup(admin, email, "users:read-metadata").andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(member.toString())).andExpect(jsonPath("$.email").doesNotExist())
                .andExpect(content().string(not(containsString("@example.test"))));
        assertEquals(1, count("audit_logs where action='USER_LOOKED_UP' and actor_type='ADMIN' and actor_user_id=? and target_id=?", admin, member));

        // Part of an address finds nothing, and the miss is audited without the address.
        lookup(admin, email.substring(3), "users:read-metadata").andExpect(status().isNotFound());
        assertEquals(1, count("audit_logs where action='USER_LOOKED_UP' and target_id is null and reason_code is null and safe_metadata is null"));

        jdbc.update("update users set deleted_at=? where id=?", Timestamp.from(NOW), member);
        lookup(admin, email, "users:read-metadata").andExpect(status().isNotFound());
    }

    @Test void lookupIsLimitedPerAdmin() throws Exception {
        UUID admin = user("admin-" + UUID.randomUUID() + "@example.test");
        for (int i = 0; i < 30; i++) lookup(admin, "nobody@example.test", "users:read-metadata").andExpect(status().isNotFound());
        lookup(admin, "nobody@example.test", "users:read-metadata").andExpect(status().isTooManyRequests());
        lookup(user("other-" + UUID.randomUUID() + "@example.test"), "nobody@example.test", "users:read-metadata")
                .andExpect(status().isNotFound());
    }

    @Test void historyListsAdminActionsOnOneAccountOnly() throws Exception {
        UUID admin = user("admin-" + UUID.randomUUID() + "@example.test");
        UUID member = user("member-" + UUID.randomUUID() + "@example.test"), other = user("other-" + UUID.randomUUID() + "@example.test");
        String url = "/api/v1/admin/users/" + member + "/actions";
        act(admin, admin, "suspend", "SECURITY_VIOLATION").andExpect(status().isConflict());
        act(admin, member, "suspend", "not a code").andExpect(status().isBadRequest());
        act(admin, member, "suspend", "SECURITY_VIOLATION").andExpect(status().isOk());
        act(admin, member, "restore", "APPEAL_APPROVED").andExpect(status().isOk());
        act(admin, other, "suspend", "SECURITY_VIOLATION").andExpect(status().isOk());
        // The person's own actions are not admin actions.
        jdbc.update("insert into audit_logs(id,actor_user_id,actor_type,action,target_type,target_id,occurred_at) values (?,?,'USER','DATA_RESET','USER',?,?)",
                UUID.randomUUID(), member, member, Timestamp.from(NOW));

        mvc.perform(get(url)).andExpect(status().isUnauthorized());
        mvc.perform(get(url).with(as(admin, "users:read-metadata"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users/{id}/actions", UUID.randomUUID()).with(as(admin, "audit:read"))).andExpect(status().isNotFound());
        mvc.perform(get(url + "?limit=0").with(as(admin, "audit:read"))).andExpect(status().isBadRequest());
        mvc.perform(get(url).with(as(admin, "audit:read"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].action", contains("USER_RESTORED", "USER_SUSPENDED")))
                .andExpect(jsonPath("$.items[*].reasonCode", contains("APPEAL_APPROVED", "SECURITY_VIOLATION")))
                .andExpect(jsonPath("$.items[0].actorUserId").value(admin.toString()))
                .andExpect(jsonPath("$.nextCursor").doesNotExist());

        UUID newest = jdbc.queryForObject("select id from audit_logs where action='USER_RESTORED'", UUID.class);
        mvc.perform(get(url + "?limit=1").with(as(admin, "audit:read"))).andExpect(jsonPath("$.nextCursor").value(newest.toString()));
        mvc.perform(get(url + "?limit=1&cursor=" + newest).with(as(admin, "audit:read")))
                .andExpect(jsonPath("$.items[*].action", contains("USER_SUSPENDED")));
        assertEquals(1, count("role_permissions rp join roles r on r.id=rp.role_id join permissions p on p.id=rp.permission_id"
                + " where r.code='ADMIN' and p.code='audit:read'"));
    }

    @Test void systemJobsMapEveryTableToOneSetOfStates() throws Exception {
        UUID admin = user("admin-" + UUID.randomUUID() + "@example.test");
        Instant soon = NOW.plusSeconds(600), late = NOW.minus(Duration.ofMinutes(61)), old = NOW.minus(Duration.ofDays(8));
        export("EXPIRED", 1, old); export("PENDING", 0, NOW); export("FAILED", 1, soon); export("FAILED", 3, NOW);
        export("PENDING", 0, late); export("FAILED", 3, old);
        report("DEAD", 5, NOW); report("FAILED", 2, soon); report("READY", 1, old); report("PROCESSING", 1, late);
        deletion("GRACE_PERIOD", 0, NOW.plus(Duration.ofDays(6))); deletion("FAILED", 4, soon); deletion("FAILED", 5, soon);
        deletion("COMPLETED", 1, old); deletion("CANCELLED", 0, soon);
        outbox("PUBLISHED", 1, NOW); outbox("DEAD", 10, NOW); outbox("FAILED", 2, soon);
        assetFile(0, NOW); assetFile(4, soon); assetFile(5, soon);

        mvc.perform(get(JOBS)).andExpect(status().isUnauthorized());
        mvc.perform(get(JOBS).with(as(admin, "admin:dashboard"))).andExpect(status().isForbidden());
        mvc.perform(get(JOBS + "/summary").with(as(admin, "admin:dashboard"))).andExpect(status().isForbidden());
        for (String bad : new String[] {"?type=AI", "?state=NOPE", "?limit=101"})
            mvc.perform(get(JOBS + bad).with(as(admin, "jobs:read"))).andExpect(status().isBadRequest());

        states(admin, "EXPORT", "DONE", "WAITING", "RETRYING", "FAILED", "STUCK", "FAILED");
        states(admin, "REPORT", "FAILED", "RETRYING", "DONE", "STUCK");
        states(admin, "DELETION", "SCHEDULED", "RETRYING", "STUCK", "DONE", "CANCELLED");
        states(admin, "OUTBOX", "FAILED", "RETRYING");
        states(admin, "ASSET_FILE", "WAITING", "RETRYING", "STUCK");

        // Stuck (export, report, deletion, image file) plus failures of the last 7 days (export, report, outbox).
        jobs(admin, "?state=ATTENTION").andExpect(jsonPath("$.items", hasSize(7)));
        mvc.perform(get(JOBS + "/summary").with(as(admin, "jobs:read"))).andExpect(jsonPath("$.attention").value(7));
        jobs(admin, "?state=FAILED").andExpect(jsonPath("$.items", hasSize(4)));
        jobs(admin, "?type=DELETION&state=SCHEDULED").andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].nextRunAt").value("2026-10-16T03:00:00Z"));
        jobs(admin, "?state=STUCK&type=DELETION").andExpect(jsonPath("$.items[0].attempt").value(5))
                .andExpect(jsonPath("$.items[0].errorCode").value("SYNTHETIC")).andExpect(jsonPath("$.items[0].nextRunAt").doesNotExist());
    }

    @Test void systemJobsPageAcrossTablesNewestFirst() throws Exception {
        UUID admin = user("admin-" + UUID.randomUUID() + "@example.test");
        UUID a = id(1), b = id(2), c = id(3);
        insertExport(a, "PENDING", 0, NOW); insertDeletion(b, "GRACE_PERIOD", 0, NOW.plusSeconds(60)); insertExport(c, "PENDING", 0, NOW);
        jobs(admin, "?limit=2").andExpect(jsonPath("$.items[*].id", contains(c.toString(), b.toString())))
                .andExpect(jsonPath("$.nextCursor").value(b.toString()));
        jobs(admin, "?limit=2&cursor=" + b).andExpect(jsonPath("$.items[*].id", contains(a.toString())))
                .andExpect(jsonPath("$.nextCursor").doesNotExist());
    }

    private ResultActions lookup(UUID admin, String email, String authority) throws Exception {
        return mvc.perform(post("/api/v1/admin/users:lookup").with(as(admin, authority))
                .contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"" + email + "\"}"));
    }
    private ResultActions act(UUID admin, UUID target, String action, String reason) throws Exception {
        return mvc.perform(post("/api/v1/admin/users/" + target + ":" + action).with(as(admin, "users:suspend"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reasonCode\":\"" + reason + "\"}"));
    }
    private ResultActions jobs(UUID admin, String query) throws Exception {
        return mvc.perform(get(JOBS + query).with(as(admin, "jobs:read"))).andExpect(status().isOk());
    }
    private void states(UUID admin, String type, String... expected) throws Exception {
        jobs(admin, "?type=" + type).andExpect(jsonPath("$.items[*].state", containsInAnyOrder(expected)));
    }
    private void export(String status, int attempt, Instant due) { insertExport(UUID.randomUUID(), status, attempt, due); }
    private void insertExport(UUID id, String status, int attempt, Instant due) {
        jdbc.update("insert into export_requests(id,user_id,format,status,attempt,available_at,last_error_code,created_at) values (?,?,'CSV',?,?,?,'SYNTHETIC',?)",
                id, user(id + "@example.test"), status, attempt, Timestamp.from(due), Timestamp.from(NOW));
    }
    private void report(String status, int attempt, Instant due) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into reports(id,user_id,report_type,period_start,period_end,timezone,version,status,attempt,available_at,lease_expires_at,created_at)
                values (?,?,'WEEKLY','2026-09-28','2026-10-04','UTC',1,?,?,?,?,?)
                """, id, user(id + "@example.test"), status, attempt, Timestamp.from(due), Timestamp.from(due), Timestamp.from(NOW));
    }
    private void deletion(String status, int attempt, Instant due) { insertDeletion(UUID.randomUUID(), status, attempt, due); }
    private void insertDeletion(UUID id, String status, int attempt, Instant due) {
        jdbc.update("insert into deletion_requests(id,user_id,subject_hash,status,requested_at,scheduled_for,attempt,last_error_code) values (?,?,?,?,?,?,?,'SYNTHETIC')",
                id, user(id + "@example.test"), new byte[] {1}, status, Timestamp.from(NOW), Timestamp.from(due), attempt);
    }
    private void outbox(String status, int attempt, Instant due) {
        jdbc.update("""
                insert into outbox_events(id,aggregate_type,aggregate_id,event_type,event_version,payload,status,attempt,available_at,created_at)
                values (?,'JOURNAL_ENTRY',?,'Synthetic',1,'{}',?,?,?,?)
                """, UUID.randomUUID(), UUID.randomUUID(), status, attempt, Timestamp.from(due), Timestamp.from(NOW));
    }
    private void assetFile(int attempt, Instant due) {
        jdbc.update("""
                insert into asset_deletion_queue(id,public_id,asset_type,delivery_type,attempt,available_at,created_at)
                values (?,'synthetic','IMAGE','AUTHENTICATED',?,?,?)
                """, UUID.randomUUID(), attempt, Timestamp.from(due), Timestamp.from(NOW));
    }
    private int count(String from, Object... args) { return jdbc.queryForObject("select count(*) from " + from, Integer.class, args); }
    private static UUID id(int n) { return UUID.fromString("01950000-0000-7000-8000-%012d".formatted(n)); }
    private static RequestPostProcessor as(UUID user, String... authorities) {
        return jwt().jwt(j -> j.subject(user.toString())).authorities(Arrays.stream(authorities)
                .<GrantedAuthority>map(SimpleGrantedAuthority::new).toList());
    }
    private UUID user(String email) {
        UUID id = UUID.randomUUID();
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
