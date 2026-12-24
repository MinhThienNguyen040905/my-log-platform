package com.mylog.safety;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.safety.application.RiskClassifier;
import com.mylog.safety.application.RiskLevel;
import com.mylog.safety.application.SafetyPolicyGate;
import com.mylog.safety.application.SafetyScreeningUseCase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-28, safety policies. The classifier is a stand-in and every contact is made up. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class AdminSafetyPolicyIntegrationTest {
    private static final String URL = "/api/v1/admin/safety";
    private static final String CONFIRMED = "{\"reviewConfirmed\":true}";
    private static final String DRAFT = "{\"minConfidence\":0.9,\"evaluationRef\":\" synthetic report \"}";
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @Autowired SensitiveDataCipher cipher;
    @Autowired SafetyPolicyGate gate;
    @Autowired SafetyScreeningUseCase screening;
    @MockitoBean RiskClassifier classifier;
    @MockitoBean VerificationDelivery delivery;
    private UUID admin;

    @BeforeEach void prepare() {
        clean();
        admin = UUID.randomUUID();
        String email = "policy-" + admin + "@example.test";
        var encrypted = cipher.encrypt("users.email", admin, admin, email);
        var now = Timestamp.from(Instant.now());
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """, admin, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), now, now);
        jdbc.update("""
                insert into safety_resources(id,locale,country_code,resource_type,name,contact_value,source_url,status,
                    version,verified_at,created_at,updated_at)
                values (?,'vi-VN','VN','HOTLINE','Synthetic line','1900 0000','https://example.test','APPROVED',1,?,?,?)
                """, UUID.randomUUID(), now, now, now);
        running(RiskClassifier.INTERNAL_PROVIDER, "v1", RiskLevel.NORMAL);
    }

    /** Tests share this database: leave no approved policy or resource behind. */
    @AfterEach void clean() {
        jdbc.update("delete from safety_policy_versions");
        jdbc.update("delete from safety_resources");
    }

    @Test void approvingReplacesThePolicyAndRetiringStopsItAtOnce() throws Exception {
        assertEquals("NONE", call(get(URL + "/status"), null, 200).get("policyState").asString());
        var draft = call(post(URL + "/policies"), DRAFT, 201);
        assertEquals("m2-curated-draft-v1", draft.get("ruleVersion").asString());
        assertEquals("MYLOG_INTERNAL", draft.get("classifierProvider").asString());
        assertEquals("v1", draft.get("classifierVersion").asString());
        assertEquals("synthetic report", draft.get("evaluationRef").asString());
        assertEquals("FAIL_SAFE", screening.screen("A calm synthetic day").decision());
        for (String body : List.of("{}", "{\"reviewConfirmed\":false}"))
            call(post(URL + "/policies/" + id(draft) + ":approve"), body, 400);

        var approved = call(post(URL + "/policies/" + id(draft) + ":approve"), CONFIRMED, 200);
        assertEquals("APPROVED", approved.get("status").asString());
        var decision = screening.screen("A calm synthetic day");
        assertEquals("ALLOW", decision.decision());
        assertEquals(draft.get("version").asString(), decision.policyVersion());
        assertTrue(allows("0.90"));
        assertFalse(allows("0.89"));
        var status = call(get(URL + "/status"), null, 200);
        assertEquals("ACTIVE", status.get("policyState").asString());
        assertEquals(id(draft), id(status.get("activePolicy")));
        assertEquals(1, status.get("visibleResources").asInt());
        assertEquals(0, status.get("dueResources").asInt());
        call(post(URL + "/policies/" + id(draft) + ":approve"), CONFIRMED, 409);

        // No policy lowers a high risk.
        running(RiskClassifier.INTERNAL_PROVIDER, "v1", RiskLevel.HIGH);
        assertEquals("SAFETY_FLOW", screening.screen("A calm synthetic day").decision());
        running(RiskClassifier.INTERNAL_PROVIDER, "v1", RiskLevel.NORMAL);

        UUID second = id(call(post(URL + "/policies"), DRAFT, 201));
        call(post(URL + "/policies/" + second + ":approve"), CONFIRMED, 200);
        assertEquals("RETIRED", jdbc.queryForObject("select status from safety_policy_versions where id=?", String.class, id(draft)));
        assertEquals(List.of("SAFETY_POLICY_APPROVED/REVIEW_CONFIRMED", "SAFETY_POLICY_RETIRED/SUPERSEDED"), audit(id(draft)));
        assertEquals(List.of("SAFETY_POLICY_APPROVED/REVIEW_CONFIRMED"), audit(second));

        // The stop works even while the classifier is down.
        when(classifier.classify(anyString())).thenReturn(Optional.empty());
        call(post(URL + "/policies/" + second + ":retire"), "{\"reasonCode\":\"bad\"}", 400);
        var retired = call(post(URL + "/policies/" + second + ":retire"), "{\"reasonCode\":\"SAFETY_INCIDENT\"}", 200);
        assertFalse(retired.get("retiredAt").isNull());
        assertFalse(allows("0.99"));
        assertEquals("NONE", call(get(URL + "/status"), null, 200).get("policyState").asString());
        call(post(URL + "/policies/" + second + ":retire"), "{\"reasonCode\":\"SAFETY_INCIDENT\"}", 409);
        assertEquals(2, call(get(URL + "/policies"), null, 200).get("items").size());
    }

    @Test void onlyTheCheckedInternalClassifierCanBeApproved() throws Exception {
        UUID draft = id(call(post(URL + "/policies"), DRAFT, 201));
        String approve = URL + "/policies/" + draft + ":approve";

        running(RiskClassifier.INTERNAL_PROVIDER, "v2", RiskLevel.NORMAL);
        call(post(approve), CONFIRMED, 409);
        running("dev-allow", "dev", RiskLevel.NORMAL);
        assertEquals("NOT_ALLOWED", check());
        call(post(approve), CONFIRMED, 409);
        call(post(URL + "/policies"), DRAFT, 409);
        when(classifier.classify(anyString())).thenReturn(Optional.empty());
        assertEquals("UNAVAILABLE", check());
        call(post(approve), CONFIRMED, 409);
        call(post(URL + "/policies"), DRAFT, 409);
        when(classifier.configured()).thenReturn(false);
        assertEquals("NOT_CONFIGURED", check());
        call(post(URL + "/policies"), DRAFT, 409);

        running(RiskClassifier.INTERNAL_PROVIDER, "v1", RiskLevel.NORMAL);
        jdbc.update("update safety_resources set status='RETIRED'");
        call(post(approve), CONFIRMED, 409);
        jdbc.update("update safety_resources set status='APPROVED'");
        assertEquals(List.of(), audit(draft));
        call(post(approve), CONFIRMED, 200);

        // Every check sends the same made-up sentence, never something from a request.
        var sent = ArgumentCaptor.forClass(String.class);
        verify(classifier, atLeastOnce()).classify(sent.capture());
        assertEquals(1, sent.getAllValues().stream().distinct().count());

        jdbc.update("update safety_policy_versions set config=jsonb_set(config,'{ruleVersion}','\"older\"') where id=?", draft);
        assertEquals("RULE_MISMATCH", call(get(URL + "/status"), null, 200).get("policyState").asString());
        jdbc.update("delete from users where id=?", admin);
        assertEquals("APPROVER_MISSING", call(get(URL + "/status"), null, 200).get("policyState").asString());
        assertFalse(allows("0.99"));
    }

    @Test void twoApprovalsAtOnceLeaveOneApprovedPolicy() throws Exception {
        var drafts = List.of(id(call(post(URL + "/policies"), DRAFT, 201)), id(call(post(URL + "/policies"), DRAFT, 201)));
        CompletableFuture.allOf(drafts.stream().map(draft -> CompletableFuture.runAsync(() -> {
            try { call(post(URL + "/policies/" + draft + ":approve"), CONFIRMED, 200); }
            catch (Exception e) { throw new IllegalStateException(e); }
        })).toArray(CompletableFuture[]::new)).join();
        assertEquals(List.of("APPROVED", "RETIRED"),
                jdbc.queryForList("select status from safety_policy_versions order by status", String.class));
    }

    @Test void refusesInvalidInputTooManyChecksAndOtherPermissions() throws Exception {
        for (String body : List.of("{}", "{\"minConfidence\":0,\"evaluationRef\":\"r\"}",
                "{\"minConfidence\":1.01,\"evaluationRef\":\"r\"}", "{\"minConfidence\":0.123456,\"evaluationRef\":\"r\"}",
                "{\"minConfidence\":0.9,\"evaluationRef\":\" \"}",
                "{\"minConfidence\":0.9,\"evaluationRef\":\"" + "x".repeat(501) + "\"}"))
            call(post(URL + "/policies"), body, 400);
        UUID id = UUID.randomUUID();
        call(post(URL + "/policies/" + id + ":approve"), CONFIRMED, 404);
        call(post(URL + "/policies/" + id + ":retire"), "{\"reasonCode\":\"MODEL_CHANGED\"}", 404);
        for (int i = 0; i < 10; i++) assertEquals("READY", check());
        call(post(URL + "/classifier:check"), null, 429);

        mvc.perform(get(URL + "/status")).andExpect(status().isUnauthorized());
        for (var request : List.of(get(URL + "/status"), get(URL + "/policies"), post(URL + "/classifier:check"),
                post(URL + "/policies").content(DRAFT), post(URL + "/policies/" + id + ":approve").content(CONFIRMED),
                post(URL + "/policies/" + id + ":retire").content("{\"reasonCode\":\"MODEL_CHANGED\"}")))
            mvc.perform(request.contentType("application/json").with(as("knowledge:review"))).andExpect(status().isForbidden());
    }

    private void running(String provider, String version, RiskLevel level) {
        when(classifier.configured()).thenReturn(true);
        when(classifier.classify(anyString())).thenAnswer(call -> {
            // The screening of a saved entry may run in a transaction; the admin check must not.
            if (call.<String>getArgument(0).startsWith("Hôm nay"))
                assertFalse(TransactionSynchronizationManager.isActualTransactionActive());
            return Optional.of(new RiskClassifier.Classification(provider, version, level, new BigDecimal("0.99")));
        });
    }
    private boolean allows(String confidence) {
        return gate.approvedPolicy("m2-curated-draft-v1", RiskClassifier.INTERNAL_PROVIDER, "v1",
                new BigDecimal(confidence), Instant.now().plusSeconds(1)).isPresent();
    }
    private String check() throws Exception {
        return call(post(URL + "/classifier:check"), null, 200).get("state").asString();
    }
    private JsonNode call(MockHttpServletRequestBuilder request, String body, int expected) throws Exception {
        if (body != null) request.contentType("application/json").content(body);
        return mapper.readTree(mvc.perform(request.with(as("safety:manage"))).andExpect(status().is(expected))
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }
    private RequestPostProcessor as(String permission) {
        return jwt().jwt(j -> j.subject(admin.toString())).authorities(new SimpleGrantedAuthority(permission));
    }
    private List<String> audit(UUID id) {
        return jdbc.queryForList("select action||'/'||reason_code from audit_logs where target_type='SAFETY_POLICY'"
                + " and target_id=? order by 1", String.class, id);
    }
    private static UUID id(JsonNode node) { return UUID.fromString(node.get("id").asString()); }
}
