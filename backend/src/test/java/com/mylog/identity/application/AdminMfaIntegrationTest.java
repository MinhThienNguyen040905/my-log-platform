package com.mylog.identity.application;

import com.mylog.TestcontainersConfiguration;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-32: a session has no admin permission until it proved the second factor. Real tokens, synthetic accounts. */
@Import({TestcontainersConfiguration.class, AdminMfaIntegrationTest.MovingClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.identity.admin-mfa.required=true",
        "spring.mail.host=localhost", "MYLOG_MAIL_FROM=noreply@mylog.local"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
@ExtendWith(OutputCaptureExtension.class)
class AdminMfaIntegrationTest {
    private static final Instant START = Instant.parse("2026-10-10T03:00:00Z");
    private static volatile Instant now = START;

    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class MovingClock {
        @Bean @Primary Clock clockAdminMfa() {
            return new Clock() {
                @Override public ZoneId getZone() { return ZoneOffset.UTC; }
                @Override public Clock withZone(ZoneId zone) { return this; }
                @Override public Instant instant() { return now; }
            };
        }
    }

    private static final String PASSWORD = "CorrectHorseBattery7!";
    private static final String HASH = new BCryptPasswordEncoder(12).encode(PASSWORD);
    private static final String MFA = "/api/v1/me/admin-mfa";
    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @Autowired AccessTokens tokens;
    @Autowired ObjectMapper mapper;
    @Autowired MockMvc mvc;
    @Autowired RequestMappingHandlerMapping requestMappingHandlerMapping;
    @MockitoBean VerificationDelivery delivery;

    private record Login(UUID user, UUID session) {}
    private record Enrolled(Login login, byte[] secret, List<String> recoveryCodes) {}

    @BeforeEach void resetClock() { now = START; }

    @Test void lockedSessionReachesNoAdminEndpointButKeepsTheJournal() throws Exception {
        for (boolean google : new boolean[] {false, true}) {
            Login login = admin(!google);
            for (String path : List.of("users", "dashboard", "ai-jobs", "system-jobs", "system-jobs/summary", "usage", "system-status",
                    "feedback", "safety/status", "safety/policies", "safety/resources"))
                call(login, get("/api/v1/admin/" + path)).andExpect(status().isForbidden());
            call(login, get("/api/v1/journal-entries")).andExpect(status().isOk());
            call(login, get("/api/v1/me")).andExpect(jsonPath("$.isAdmin").value(true))
                    .andExpect(jsonPath("$.adminPermissions").isEmpty())
                    .andExpect(jsonPath("$.adminMfa").value("SETUP_REQUIRED"));
        }
        // The rest, including endpoints added later: each one must ask for a permission, and a locked session has none.
        int checked = 0;
        for (var mapping : requestMappingHandlerMapping.getHandlerMethods().entrySet()) {
            if (mapping.getKey().getPatternValues().stream().noneMatch(path -> path.startsWith("/api/v1/admin/"))) continue;
            var handler = mapping.getValue();
            assertTrue(AnnotatedElementUtils.hasAnnotation(handler.getMethod(), PreAuthorize.class)
                    || AnnotatedElementUtils.hasAnnotation(handler.getBeanType(), PreAuthorize.class), handler + " asks for no permission");
            checked++;
        }
        assertTrue(checked > 30, "found only " + checked + " admin endpoints");
    }

    @Test void setupOpensThisSessionOnlyAndTellsTheOwner(CapturedOutput output) throws Exception {
        Login login = admin(true), other = new Login(login.user(), session(login.user(), now));
        send(login, "/setup", "{\"password\":\"WrongPassword123!\"}").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("PASSWORD_INCORRECT"));
        Enrolled admin = enroll(login);
        assertEquals(10, admin.recoveryCodes().stream().distinct().count());

        String me = call(login, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("VERIFIED"))
                .andExpect(jsonPath("$.adminMfaVerifiedUntil").value(START.plus(Duration.ofHours(12)).toString()))
                .andExpect(jsonPath("$.adminPermissions").isNotEmpty()).andReturn().getResponse().getContentAsString();
        call(login, get("/api/v1/admin/users")).andExpect(status().isOk());
        call(other, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("CODE_REQUIRED"));
        call(other, get("/api/v1/admin/users")).andExpect(status().isForbidden());
        verify(delivery, timeout(5000)).sendAdminMfaAlert(eq(email(login.user())), eq(AdminMfaChangedEvent.Change.ENABLED), any());
        assertEquals(List.of("ADMIN_MFA_ENABLED"), audits(login.user()));

        String secret = Totp.base32(admin.secret());
        assertFalse(me.contains(secret));
        assertFalse(output.getAll().contains(secret), "secret logged");
        admin.recoveryCodes().forEach(code -> assertFalse(output.getAll().contains(code), "recovery code logged"));
        assertFalse(jdbc.queryForList("select * from admin_mfa where user_id=?", login.user()).toString().contains(secret));
    }

    @Test void codeOpensTheSessionForTwelveHoursAndRefreshDoesNotExtendIt() throws Exception {
        Enrolled admin = enroll(admin(true));
        now = now.plusSeconds(60);
        UUID id = UUID.randomUUID();
        Login next = new Login(admin.login().user(), session(admin.login().user(), now, id));
        verifyCode(next, code(admin)).andExpect(status().isOk()).andExpect(jsonPath("$.recoveryCodesLeft").value(10))
                .andExpect(jsonPath("$.verifiedUntil").value(now.plus(Duration.ofHours(12)).toString()));
        now = now.plus(Duration.ofHours(12)).minusSeconds(1);
        mvc.perform(post("/api/v1/auth/refresh").contentType("application/json")
                .content("{\"refreshToken\":\"" + refreshToken(id) + "\"}")).andExpect(status().isOk());
        call(next, get("/api/v1/admin/users")).andExpect(status().isOk());
        now = now.plusSeconds(1);
        call(next, get("/api/v1/admin/users")).andExpect(status().isForbidden());
        call(next, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("CODE_REQUIRED"))
                .andExpect(jsonPath("$.isAdmin").value(true));
    }

    @Test void codeWorksOnceEvenForParallelRequests() throws Exception {
        Enrolled admin = enroll(admin(true));
        // The code that confirmed the setup is used up as well.
        verifyCode(admin.login(), code(admin)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("MFA_CODE_INVALID"));
        now = now.plusSeconds(60);
        String code = code(admin);
        try (var pool = Executors.newFixedThreadPool(2)) {
            Callable<Integer> attempt = () -> verifyCode(admin.login(), code).andReturn().getResponse().getStatus();
            var results = new ArrayList<Integer>();
            for (var result : pool.invokeAll(List.of(attempt, attempt))) results.add(result.get());
            results.sort(null);
            assertEquals(List.of(200, 400), results);
        }
        String old = code(admin);
        now = now.plusSeconds(90);
        verifyCode(admin.login(), old).andExpect(status().isBadRequest());
    }

    @Test void fiveWrongCodesBlockTheFactorNotTheAccount() throws Exception {
        Enrolled admin = enroll(admin(true));
        Login next = new Login(admin.login().user(), session(admin.login().user(), now));
        now = now.plusSeconds(60);
        for (int i = 0; i < 5; i++) verifyCode(next, wrong(admin)).andExpect(status().isBadRequest());
        verifyCode(next, code(admin)).andExpect(status().isTooManyRequests());
        verifyRecovery(next, admin.recoveryCodes().getFirst()).andExpect(status().isTooManyRequests());
        call(next, get("/api/v1/journal-entries")).andExpect(status().isOk());
        assertEquals(1, audits(next.user()).stream().filter("ADMIN_MFA_LOCKED"::equals).count());
        now = now.plus(Duration.ofMinutes(15)).plusSeconds(1);
        verifyCode(next, code(admin)).andExpect(status().isOk());
    }

    @Test void recoveryCodeWorksOnceAndANewSetReplacesTheOld() throws Exception {
        Enrolled admin = enroll(admin(true));
        Login next = new Login(admin.login().user(), session(admin.login().user(), now));
        verifyRecovery(next, " " + admin.recoveryCodes().getFirst().toUpperCase().replace("-", " "))
                .andExpect(status().isOk()).andExpect(jsonPath("$.recoveryCodesLeft").value(9));
        call(next, get("/api/v1/admin/users")).andExpect(status().isOk());
        verify(delivery, timeout(5000)).sendAdminMfaAlert(eq(email(next.user())), eq(AdminMfaChangedEvent.Change.RECOVERY_USED), any());
        verifyRecovery(next, admin.recoveryCodes().getFirst()).andExpect(status().isBadRequest());
        now = now.plusSeconds(60);
        List<String> fresh = codes(send(next, "/recovery-codes:regenerate", body(code(admin))).andExpect(status().isOk()));
        verifyRecovery(next, admin.recoveryCodes().get(1)).andExpect(status().isBadRequest());
        verifyRecovery(next, fresh.getFirst()).andExpect(status().isOk());
        assertTrue(audits(next.user()).containsAll(List.of("ADMIN_MFA_RECOVERY_USED", "ADMIN_MFA_RECOVERY_REGENERATED")));
    }

    @Test void changingPhoneKeepsTheOldSecretUntilTheNewOneIsProved() throws Exception {
        Enrolled admin = enroll(admin(true));
        Login login = admin.login(), other = new Login(login.user(), session(login.user(), now));
        now = now.plusSeconds(60);
        send(other, "/setup", body(code(admin))).andExpect(status().isForbidden());
        send(login, "/setup", "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isBadRequest());
        byte[] secret = secret(send(login, "/setup", body(code(admin))).andExpect(status().isOk()));
        send(login, "/setup:confirm", body(wrong(admin))).andExpect(status().isBadRequest());

        now = now.plusSeconds(60);
        verifyCode(other, code(admin)).andExpect(status().isOk());
        codes(send(login, "/setup:confirm", body(Totp.code(secret, Totp.step(now)))).andExpect(status().isOk()));
        call(login, get("/api/v1/admin/users")).andExpect(status().isOk());
        call(other, get("/api/v1/admin/users")).andExpect(status().isForbidden());
        now = now.plusSeconds(60);
        verifyCode(other, code(admin)).andExpect(status().isBadRequest());
        verifyCode(other, Totp.code(secret, Totp.step(now))).andExpect(status().isOk());
        assertTrue(audits(login.user()).contains("ADMIN_MFA_RESET"));
    }

    @Test void pendingSecretExpiresAndMissingFactorConflicts() throws Exception {
        Login login = admin(true);
        verifyCode(login, "123456").andExpect(status().isConflict());
        send(login, "/recovery-codes:regenerate", body("123456")).andExpect(status().isConflict());
        send(login, "/setup:confirm", body("123456")).andExpect(status().isConflict());
        byte[] secret = secret(send(login, "/setup", "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isOk()));
        now = now.plus(Duration.ofMinutes(10));
        send(login, "/setup:confirm", body(Totp.code(secret, Totp.step(now)))).andExpect(status().isConflict());
        call(login, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("SETUP_REQUIRED"));
    }

    @Test void googleAccountNeedsARecentSignIn() throws Exception {
        Login login = admin(false);
        now = now.plus(Duration.ofMinutes(11));
        send(login, "/setup", "{}").andExpect(status().isForbidden()).andExpect(jsonPath("$.detail").value("RECENT_LOGIN_REQUIRED"));
        send(new Login(login.user(), session(login.user(), now)), "/setup", "{}").andExpect(status().isOk());
    }

    @Test void onlyAdministratorsAndOnlyWellFormedRequests() throws Exception {
        UUID user = user(true);
        Login plain = new Login(user, session(user, now));
        send(plain, "/setup", "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isForbidden());
        verifyCode(plain, "123456").andExpect(status().isForbidden());
        call(plain, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("NOT_APPLICABLE")).andExpect(jsonPath("$.isAdmin").value(false));
        Login login = admin(true);
        send(login, ":verify", "{}").andExpect(status().isBadRequest());
        send(login, ":verify", "{\"code\":\"123456\",\"recoveryCode\":\"abcde-fghjk\"}").andExpect(status().isBadRequest());
        verifyCode(login, "12345a").andExpect(status().isBadRequest());
        mvc.perform(post(MFA + "/setup").contentType("application/json").content("{}")).andExpect(status().isUnauthorized());
    }

    @Test void losingTheRoleRemovesAccessAndDeletingTheRowRestartsSetup() throws Exception {
        Enrolled admin = enroll(admin(true));
        Login login = admin.login();
        jdbc.update("delete from admin_mfa where user_id=?", login.user());
        assertEquals(0, jdbc.queryForObject("select count(*) from admin_mfa_recovery_codes where user_id=?", Integer.class, login.user()));
        call(login, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("SETUP_REQUIRED"));
        call(login, get("/api/v1/admin/users")).andExpect(status().isForbidden());
        jdbc.update("delete from user_roles where user_id=?", login.user());
        call(login, get("/api/v1/me")).andExpect(jsonPath("$.adminMfa").value("NOT_APPLICABLE")).andExpect(jsonPath("$.isAdmin").value(false));
    }

    @Test void onlyLocalAndTestMayTurnItOff() {
        for (String[] profiles : new String[][] {{}, {"staging"}, {"prod"}, {"prod", "local"}, {"staging", "test"}})
            assertThrows(IllegalStateException.class, () -> service(false, profiles), String.join(",", profiles));
        assertDoesNotThrow(() -> service(false, "local"));
        assertDoesNotThrow(() -> service(false, "test"));
        assertDoesNotThrow(() -> service(true, "prod"));
    }

    private static AdminMfaService service(boolean required, String... profiles) {
        var environment = new MockEnvironment();
        environment.setActiveProfiles(profiles);
        return new AdminMfaService(null, null, null, null, null, null, null, environment, required);
    }

    private Enrolled enroll(Login login) throws Exception {
        byte[] secret = secret(send(login, "/setup", "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store")));
        List<String> codes = codes(send(login, "/setup:confirm", body(Totp.code(secret, Totp.step(now)))).andExpect(status().isOk()));
        return new Enrolled(login, secret, codes);
    }

    private static String code(Enrolled admin) { return Totp.code(admin.secret(), Totp.step(now)); }

    /** A code that belongs to none of the accepted steps. */
    private static String wrong(Enrolled admin) {
        long step = Totp.step(now);
        for (int i = 0; ; i++) {
            String candidate = "%06d".formatted(i);
            if (java.util.stream.LongStream.rangeClosed(step - 1, step + 1)
                    .noneMatch(near -> Totp.code(admin.secret(), near).equals(candidate))) return candidate;
        }
    }

    private static String body(String code) { return "{\"code\":\"" + code + "\"}"; }

    private ResultActions verifyCode(Login login, String code) throws Exception { return send(login, ":verify", body(code)); }

    private ResultActions verifyRecovery(Login login, String code) throws Exception {
        return send(login, ":verify", "{\"recoveryCode\":\"" + code + "\"}");
    }

    private ResultActions send(Login login, String path, String body) throws Exception {
        return call(login, post(MFA + path).contentType("application/json").content(body));
    }

    private ResultActions call(Login login, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.header("Authorization", "Bearer " + tokens.issue(login.user(), login.session())));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return mapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private byte[] secret(ResultActions result) throws Exception {
        JsonNode body = json(result);
        String secret = body.get("secret").asString();
        assertTrue(body.get("otpauthUri").asString().startsWith("otpauth://totp/MyLog:admin?secret=" + secret));
        return Totp.fromBase32(secret);
    }

    private List<String> codes(ResultActions result) throws Exception {
        var codes = new ArrayList<String>();
        JsonNode list = json(result).get("recoveryCodes");
        assertNotNull(list);
        list.forEach(code -> codes.add(code.asString()));
        assertEquals(10, codes.size());
        return codes;
    }

    private List<String> audits(UUID user) {
        return jdbc.queryForList("select action from audit_logs where actor_user_id=? and action like 'ADMIN_MFA%'", String.class, user);
    }

    private static String email(UUID user) { return "mfa-" + user + "@example.test"; }

    private Login admin(boolean withPassword) {
        UUID id = user(withPassword);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_at) select ?,id,now() from roles where code='ADMIN'", id);
        return new Login(id, session(id, now));
    }

    private static String refreshToken(UUID session) { return "synthetic-refresh-" + session; }

    private UUID session(UUID user, Instant createdAt) { return session(user, createdAt, UUID.randomUUID()); }

    private UUID session(UUID user, Instant createdAt, UUID id) {
        jdbc.update("""
                insert into auth_sessions(id,user_id,token_family_id,current_token_hash,last_used_at,expires_at,created_at)
                values (?,?,?,?,?,?,?)
                """, id, user, UUID.randomUUID(), cipher.tokenHash(refreshToken(id)), Timestamp.from(createdAt),
                Timestamp.from(START.plus(Duration.ofDays(5))), Timestamp.from(createdAt));
        return id;
    }

    private UUID user(boolean withPassword) {
        UUID id = UUID.randomUUID();
        var encrypted = cipher.encrypt("users.email", id, id, email(id));
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,?,?,'ACTIVE',?,?)
                """, id, cipher.lookupHash(email(id)), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), withPassword ? HASH : null, withPassword ? "LOCAL" : "GOOGLE",
                Timestamp.from(now), Timestamp.from(now));
        profiles.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", now);
        return id;
    }
}
