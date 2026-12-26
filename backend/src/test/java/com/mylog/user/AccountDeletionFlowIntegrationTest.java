package com.mylog.user;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.identity.infrastructure.GoogleOAuthClient;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.AccountDeletionService;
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
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-23 over HTTP: asking for deletion, taking it back by signing in, and what remains afterwards. Synthetic data only. */
@Import({TestcontainersConfiguration.class, AccountDeletionFlowIntegrationTest.FixedClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost", "MYLOG_MAIL_FROM=noreply@mylog.local",
        "mylog.identity.oauth.google.enabled=true", "mylog.identity.oauth.google.client-id=synthetic-client",
        "mylog.identity.oauth.google.client-secret=synthetic-secret", "logging.level.root=WARN",
        // The worker runs only when a test asks for it.
        "mylog.deletion.poll-delay-ms=3600000"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class AccountDeletionFlowIntegrationTest {
    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean @Primary Clock clockAccountDeletion() { return Clock.fixed(NOW, ZoneId.of("UTC")); }
    }
    private static final Instant NOW = Instant.parse("2026-10-10T03:00:00Z");
    private static final String PASSWORD = "CorrectHorseBattery7!";
    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @Autowired AccountDeletionService deletion;
    @Autowired MockMvc mvc;
    @MockitoBean VerificationDelivery delivery;
    @MockitoBean GoogleOAuthClient google;

    @BeforeEach void noAdmins() {
        jdbc.update("delete from user_roles where role_id in (select id from roles where code='ADMIN')");
    }

    @Test void requestClosesTheAccountAndSigningInAgainTakesItBack() throws Exception {
        UUID owner = user(true), session = session(owner, NOW.minusSeconds(86400));
        mvc.perform(get("/api/v1/me").with(as(owner, session))).andExpect(status().isOk())
                .andExpect(jsonPath("$.accountDeletionEnabled").value(true));
        login(owner, PASSWORD).andExpect(status().isOk()).andExpect(jsonPath("$.deletionCancelled").value(false));

        request(owner, session, PASSWORD).andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("GRACE_PERIOD"))
                .andExpect(jsonPath("$.scheduledFor").value("2026-10-17T03:00:00Z"));
        assertEquals("DELETION_PENDING", accountStatus(owner));
        assertEquals(0, count("auth_sessions where revoked_at is null and user_id=?", owner));
        // Shown in the owner's time zone.
        verify(delivery, timeout(5000)).sendAccountDeletionScheduled(email(owner), "10:00 ngày 17/10/2026 (múi giờ Asia/Ho_Chi_Minh)");

        login(owner, "WrongPassword123!").andExpect(status().isUnauthorized());
        assertEquals("DELETION_PENDING", accountStatus(owner));
        login(owner, PASSWORD).andExpect(status().isOk()).andExpect(jsonPath("$.deletionCancelled").value(true));
        assertEquals("ACTIVE", accountStatus(owner));
        assertEquals(1, count("deletion_requests where status='CANCELLED' and user_id=?", owner));
        assertEquals(1, count("audit_logs where action='ACCOUNT_DELETION_CANCELLED' and target_id=?", owner));
        login(owner, PASSWORD).andExpect(status().isOk()).andExpect(jsonPath("$.deletionCancelled").value(false));

        deletion.poll();
        assertEquals(1, count("users where id=?", owner), "a cancelled request deletes nothing");
        // The account can be closed again later.
        request(owner, session(owner, NOW), PASSWORD).andExpect(status().isAccepted());
    }

    @Test void onceTheWaitIsOverSigningInNoLongerHelps() throws Exception {
        UUID owner = user(true);
        request(owner, session(owner, NOW), PASSWORD).andExpect(status().isAccepted());
        due(owner, NOW);
        login(owner, PASSWORD).andExpect(status().isUnauthorized());
        for (String state : new String[] {"PROCESSING", "FAILED"}) {
            jdbc.update("update deletion_requests set status=?, scheduled_for=? where user_id=?", state,
                    Timestamp.from(NOW.plusSeconds(3600)), owner);
            login(owner, PASSWORD).andExpect(status().isUnauthorized());
        }
        assertEquals("DELETION_PENDING", accountStatus(owner));
    }

    @Test void wrongPasswordsAreRefusedAndLimited() throws Exception {
        UUID owner = user(true), session = session(owner, NOW);
        mvc.perform(post("/api/v1/account-deletion-requests").contentType("application/json").content("{}"))
                .andExpect(status().isUnauthorized());
        request(owner, session, null).andExpect(status().isForbidden()).andExpect(jsonPath("$.detail").value("PASSWORD_INCORRECT"));
        for (int i = 0; i < 4; i++) request(owner, session, "WrongPassword123!").andExpect(status().isForbidden());
        request(owner, session, PASSWORD).andExpect(status().isTooManyRequests());
        assertEquals("ACTIVE", accountStatus(owner));
        verify(delivery, after(300).never()).sendAccountDeletionScheduled(eq(email(owner)), any());
    }

    @Test void aSecondActiveRequestIsAConflict() throws Exception {
        UUID owner = user(true);
        jdbc.update("""
                insert into deletion_requests(id,user_id,subject_hash,status,requested_at,scheduled_for)
                values (?,?,?,'GRACE_PERIOD',?,?)
                """, UUID.randomUUID(), owner, cipher.lookupHash("synthetic"), Timestamp.from(NOW), Timestamp.from(NOW.plusSeconds(60)));
        request(owner, session(owner, NOW), PASSWORD).andExpect(status().isConflict());
        assertEquals("ACTIVE", accountStatus(owner));
    }

    @Test void googleAccountNeedsARecentSignInAndCancelsBySigningIn() throws Exception {
        UUID owner = user(false);
        request(owner, session(owner, NOW.minusSeconds(601)), null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("RECENT_LOGIN_REQUIRED"));
        request(owner, session(owner, NOW.minusSeconds(599)), null).andExpect(status().isAccepted());

        // First by the address (the Google identity is not linked yet), then by the linked identity.
        when(google.verifyIdToken("synthetic-token"))
                .thenReturn(new GoogleOAuthClient.GoogleTokenPayload("sub-" + owner, email(owner), true, "Synthetic"));
        googleLogin().andExpect(status().isOk()).andExpect(jsonPath("$.deletionCancelled").value(true));
        assertEquals("ACTIVE", accountStatus(owner));
        request(owner, session(owner, NOW), null).andExpect(status().isAccepted());
        googleLogin().andExpect(status().isOk()).andExpect(jsonPath("$.deletionCancelled").value(true));
        googleLogin().andExpect(status().isOk()).andExpect(jsonPath("$.deletionCancelled").value(false));

        request(owner, session(owner, NOW), null).andExpect(status().isAccepted());
        due(owner, NOW);
        googleLogin().andExpect(status().isUnauthorized());
        assertEquals("DELETION_PENDING", accountStatus(owner));
    }

    @Test void deletionKeepsWhatAdminsDidAndSendsTheLastEmail() throws Exception {
        UUID owner = user(true), admin = admin();
        audit(admin, "ADMIN", "USER_SUSPENDED", owner);
        audit(owner, "USER", "PASSWORD_CHANGED", owner);
        request(owner, session(owner, NOW), PASSWORD).andExpect(status().isAccepted());
        due(owner, NOW.minusSeconds(1));
        // A failing mail server does not undo the deletion.
        doThrow(new IllegalStateException("synthetic mail outage")).when(delivery).sendAccountDeleted(email(owner));
        deletion.poll();
        assertEquals(0, count("users where id=?", owner));
        assertEquals(1, count("audit_logs where action='USER_SUSPENDED' and target_id=?", owner));
        assertEquals(0, count("audit_logs where action='PASSWORD_CHANGED' and target_id=?", owner));
        verify(delivery, timeout(5000)).sendAccountDeleted(email(owner));
        login(owner, PASSWORD).andExpect(status().isUnauthorized());
        assertEquals(1, count("users where id=?", admin));
    }

    @Test void theLastActiveAdminCannotLeave() throws Exception {
        UUID first = admin(), second = admin();
        jdbc.update("update users set status='SUSPENDED' where id=?", second);
        UUID session = session(first, NOW);
        request(first, session, PASSWORD).andExpect(status().isConflict()).andExpect(jsonPath("$.detail").value("LAST_ADMIN"));
        assertEquals("ACTIVE", accountStatus(first));
        verify(delivery, after(300).never()).sendAccountDeletionScheduled(eq(email(first)), any());

        // Both leave at the same moment: exactly one of them may.
        jdbc.update("update users set status='ACTIVE' where id=?", second);
        UUID other = session(second, NOW);
        try (var pool = Executors.newFixedThreadPool(2)) {
            Callable<Integer> one = () -> request(first, session, PASSWORD).andReturn().getResponse().getStatus();
            Callable<Integer> two = () -> request(second, other, PASSWORD).andReturn().getResponse().getStatus();
            var results = pool.invokeAll(java.util.List.of(one, two));
            assertEquals(202 + 409, results.get(0).get() + results.get(1).get());
        }
        assertEquals(1, jdbc.queryForObject("select count(*) from users where status='ACTIVE' and id in (?,?)", Integer.class, first, second));
    }

    private ResultActions request(UUID user, UUID session, String password) throws Exception {
        return mvc.perform(post("/api/v1/account-deletion-requests").with(as(user, session)).contentType("application/json")
                .content(password == null ? "{}" : "{\"password\":\"" + password + "\"}"));
    }

    private ResultActions login(UUID user, String password) throws Exception {
        return mvc.perform(post("/api/v1/auth/login").contentType("application/json")
                .content("{\"email\":\"" + email(user) + "\",\"password\":\"" + password + "\"}"));
    }

    private ResultActions googleLogin() throws Exception {
        return mvc.perform(post("/api/v1/auth/google").contentType("application/json").content("{\"idToken\":\"synthetic-token\"}"));
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor as(UUID user, UUID session) {
        return jwt().jwt(token -> token.subject(user.toString()).claim("sid", session.toString()));
    }

    private void due(UUID user, Instant at) {
        jdbc.update("update deletion_requests set scheduled_for=? where status='GRACE_PERIOD' and user_id=?", Timestamp.from(at), user);
    }

    private void audit(UUID actor, String type, String action, UUID target) {
        jdbc.update("insert into audit_logs(id,actor_user_id,actor_type,action,target_type,target_id,occurred_at) values (?,?,?,?,'USER',?,?)",
                UUID.randomUUID(), actor, type, action, target, Timestamp.from(NOW));
    }

    private int count(String where, Object... args) {
        return jdbc.queryForObject("select count(*) from " + where, Integer.class, args);
    }

    private String accountStatus(UUID user) {
        return jdbc.queryForObject("select status from users where id=?", String.class, user);
    }

    private static String email(UUID user) { return "leave-" + user + "@example.test"; }

    private UUID admin() {
        UUID id = user(true);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_at) select ?,id,? from roles where code='ADMIN'", id, Timestamp.from(NOW));
        return id;
    }

    private UUID session(UUID user, Instant createdAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into auth_sessions(id,user_id,token_family_id,current_token_hash,last_used_at,expires_at,created_at)
                values (?,?,?,?,?,?,?)
                """, id, user, UUID.randomUUID(), cipher.tokenHash("leave-session-" + id), Timestamp.from(createdAt),
                Timestamp.from(NOW.plusSeconds(3600)), Timestamp.from(createdAt));
        return id;
    }

    private UUID user(boolean withPassword) {
        UUID id = UUID.randomUUID();
        var encrypted = cipher.encrypt("users.email", id, id, email(id));
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,email_verified_at,created_at,updated_at)
                values (?,?,?,?,?,?,?,?,'ACTIVE',?,?,?)
                """, id, cipher.lookupHash(email(id)), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), withPassword ? new BCryptPasswordEncoder(12).encode(PASSWORD) : null,
                withPassword ? "LOCAL" : "GOOGLE", Timestamp.from(NOW), Timestamp.from(NOW), Timestamp.from(NOW));
        profiles.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", NOW);
        return id;
    }
}
