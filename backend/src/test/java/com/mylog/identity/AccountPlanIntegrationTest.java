package com.mylog.identity;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.junit.jupiter.Testcontainers;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-30: admin grants or removes Pro; the account owner sees the plan in force through GET /me. */
@Import({TestcontainersConfiguration.class, AccountPlanIntegrationTest.FixedClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class AccountPlanIntegrationTest {
    private static final Instant NOW = Instant.parse("2026-10-10T00:00:00Z");

    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean @Primary Clock clockAccountPlan() { return Clock.fixed(NOW, ZoneId.of("UTC")); }
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @MockitoBean VerificationDelivery delivery;

    @Test void adminGrantsAndRemovesProAndOwnerSeesPlanInForce() throws Exception {
        UUID admin = user(); UUID member = user();
        assertEquals(1, jdbc.queryForObject("""
                select count(*) from role_permissions rp join roles r on r.id=rp.role_id
                join permissions p on p.id=rp.permission_id where r.code='SYSTEM_ADMIN' and p.code='users:manage-plan'
                """, Integer.class));

        mvc.perform(get("/api/v1/me").with(as(member))).andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("FREE")).andExpect(jsonPath("$.planExpiresAt").isEmpty());
        mvc.perform(get("/api/v1/admin/users/{id}/metadata", member).with(as(admin, "users:read-metadata")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.plan").value("FREE"))
                .andExpect(jsonPath("$.effectivePlan").value("FREE"));

        mvc.perform(plan(member, "{\"plan\":\"PRO\",\"expiresAt\":\"2026-11-10T00:00:00Z\",\"reasonCode\":\"PROMOTION\"}")
                        .with(as(admin, "users:manage-plan")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.plan").value("PRO"))
                .andExpect(jsonPath("$.planExpiresAt").value("2026-11-10T00:00:00Z"))
                .andExpect(jsonPath("$.effectivePlan").value("PRO")).andExpect(jsonPath("$.version").value(1));
        mvc.perform(get("/api/v1/me").with(as(member))).andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("PRO"))
                .andExpect(jsonPath("$.planExpiresAt").value("2026-11-10T00:00:00Z"));

        mvc.perform(plan(member, "{\"plan\":\"PRO\",\"expiresAt\":null,\"reasonCode\":\"BETA_TESTER\"}")
                        .with(as(admin, "users:manage-plan")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.planExpiresAt").isEmpty())
                .andExpect(jsonPath("$.effectivePlan").value("PRO"));

        mvc.perform(plan(member, "{\"plan\":\"FREE\",\"reasonCode\":\"PLAN_ENDED\"}").with(as(admin, "users:manage-plan")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.plan").value("FREE"))
                .andExpect(jsonPath("$.effectivePlan").value("FREE"));
        mvc.perform(get("/api/v1/me").with(as(member))).andExpect(jsonPath("$.plan").value("FREE"));

        assertEquals(2, audits(member, "USER_PLAN_SET_PRO"));
        assertEquals(1, audits(member, "USER_PLAN_SET_FREE"));
        assertEquals("PLAN_ENDED", jdbc.queryForObject(
                "select reason_code from audit_logs where target_id=? and action='USER_PLAN_SET_FREE'", String.class, member));
    }

    @Test void expiredProReadsAsFree() throws Exception {
        UUID admin = user(); UUID member = user();
        jdbc.update("update users set plan_tier='PRO', plan_expires_at=? where id=?",
                Timestamp.from(NOW.minusSeconds(60)), member);
        mvc.perform(get("/api/v1/me").with(as(member))).andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("FREE")).andExpect(jsonPath("$.planExpiresAt").isEmpty());
        mvc.perform(get("/api/v1/admin/users/{id}/metadata", member).with(as(admin, "users:read-metadata")))
                .andExpect(jsonPath("$.plan").value("PRO")).andExpect(jsonPath("$.effectivePlan").value("FREE"));
    }

    @Test void rejectsMissingPermissionBadInputSelfChangeAndUnknownAccount() throws Exception {
        UUID admin = user(); UUID member = user();
        String grant = "{\"plan\":\"PRO\",\"reasonCode\":\"PROMOTION\"}";
        mvc.perform(plan(member, grant)).andExpect(status().isUnauthorized());
        mvc.perform(plan(member, grant).with(as(admin, "users:suspend"))).andExpect(status().isForbidden());

        for (String body : new String[] {
                "{\"plan\":\"GOLD\",\"reasonCode\":\"PROMOTION\"}",
                "{\"plan\":\"PRO\",\"reasonCode\":\"bad code\"}",
                "{\"plan\":\"PRO\",\"expiresAt\":\"2026-10-09T00:00:00Z\",\"reasonCode\":\"PROMOTION\"}",
                "{\"plan\":\"FREE\",\"expiresAt\":\"2026-12-01T00:00:00Z\",\"reasonCode\":\"PLAN_ENDED\"}"})
            mvc.perform(plan(member, body).with(as(admin, "users:manage-plan"))).andExpect(status().isBadRequest());

        mvc.perform(plan(admin, grant).with(as(admin, "users:manage-plan"))).andExpect(status().isConflict());
        mvc.perform(plan(UUID.randomUUID(), grant).with(as(admin, "users:manage-plan"))).andExpect(status().isNotFound());
        jdbc.update("update users set status='DELETION_PENDING' where id=?", member);
        mvc.perform(plan(member, grant).with(as(admin, "users:manage-plan"))).andExpect(status().isConflict());
        assertEquals(0, audits(member, "USER_PLAN_SET_PRO"));
    }

    private MockHttpServletRequestBuilder plan(UUID target, String body) {
        return put("/api/v1/admin/users/{id}/plan", target).contentType("application/json").content(body);
    }
    private static org.springframework.test.web.servlet.request.RequestPostProcessor as(UUID user, String... authorities) {
        return jwt().jwt(j -> j.subject(user.toString())).authorities(java.util.Arrays.stream(authorities)
                .<org.springframework.security.core.GrantedAuthority>map(SimpleGrantedAuthority::new).toList());
    }
    private int audits(UUID target, String action) {
        return jdbc.queryForObject("select count(*) from audit_logs where target_id=? and action=?",
                Integer.class, target, action);
    }
    private UUID user() {
        UUID id = UUID.randomUUID(); String email = "plan-" + id + "@example.test";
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
