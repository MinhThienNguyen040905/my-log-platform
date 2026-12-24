package com.mylog.safety;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** UC-28, support resources. Every contact here is made up. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class AdminSafetyResourceIntegrationTest {
    private static final String URL = "/api/v1/admin/safety/resources";
    private static final String CONFIRMED = "{\"reviewConfirmed\":true}";
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @Autowired SensitiveDataCipher cipher;
    @MockitoBean VerificationDelivery delivery;
    private UUID admin;

    @BeforeEach void createAdmin() {
        removeResources();
        admin = UUID.randomUUID();
        String email = "safety-" + admin + "@example.test";
        var encrypted = cipher.encrypt("users.email", admin, admin, email);
        var now = Timestamp.from(Instant.now());
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """, admin, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), now, now);
    }

    /** Tests share this database, and both sides expect to start without an approved resource. */
    @AfterEach void removeResources() { jdbc.update("delete from safety_resources"); }

    @Test void approvedReplacementTakesOverWithoutAGap() throws Exception {
        UUID first = id(call(post(URL), body("Synthetic line", "1900 0000", null), 201));
        assertEquals(List.of(), publicNames());
        call(patch(URL + "/" + first), body("Synthetic line A", " (024) 0000-0000 ", null), 200);
        var approved = call(post(URL + "/" + first + ":approve"), CONFIRMED, 200);
        assertEquals("(024) 0000-0000", approved.get("contactValue").asString());
        assertTrue(approved.get("visible").asBoolean());
        assertEquals(Duration.ofDays(180), Duration.between(instant(approved, "verifiedAt"), instant(approved, "verifyDueAt")));
        assertEquals(List.of("Synthetic line A"), publicNames());

        // An approved resource is changed only through a replacement, one at a time.
        call(patch(URL + "/" + first), body("Edited", "1900 0000", null), 409);
        call(post(URL + "/" + first + ":approve"), CONFIRMED, 409);
        var draft = call(post(URL), body("Synthetic line B", "1900 0001", first), 201);
        assertEquals(2, draft.get("version").asInt());
        assertEquals(first.toString(), draft.get("replacesId").asString());
        call(post(URL), body("Synthetic line C", "1900 0002", first), 409);
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () -> jdbc.update("""
                insert into safety_resources(id,locale,country_code,resource_type,name,status,version,replaces_id,created_at,updated_at)
                values (?,'vi-VN','VN','HOTLINE','Second draft','DRAFT',2,?,now(),now())
                """, UUID.randomUUID(), first));
        assertEquals(List.of("Synthetic line A"), publicNames());

        UUID second = id(draft);
        call(post(URL + "/" + second + ":approve"), CONFIRMED, 200);
        assertEquals(List.of("Synthetic line B"), publicNames());
        assertEquals("RETIRED", jdbc.queryForObject("select status from safety_resources where id=?", String.class, first));
        assertEquals(List.of("SAFETY_RESOURCE_APPROVED/REVIEW_CONFIRMED", "SAFETY_RESOURCE_RETIRED/SUPERSEDED"), audit(first));
        assertEquals(List.of("SAFETY_RESOURCE_APPROVED/REVIEW_CONFIRMED"), audit(second));
        assertEquals(1, jdbc.queryForObject("select count(*) from safety_resources where id=? and created_by=? and approved_by=?",
                Integer.class, second, admin, admin));

        call(post(URL), body("Too late", "1900 0003", first), 409);
        var all = call(get(URL), null, 200).get("items");
        assertEquals(2, all.size());
        assertEquals(1, call(get(URL + "?status=RETIRED"), null, 200).get("items").size());
        call(get(URL + "?status=LIVE"), null, 400);

        // The approver's account can be deleted; the contact stays.
        jdbc.update("delete from users where id=?", admin);
        assertEquals(List.of("Synthetic line B"), publicNames());
    }

    @Test void verifyRestartsTheClockAndRetireHidesAtOnce() throws Exception {
        UUID id = id(call(post(URL), body("Synthetic line", "115", null), 201));
        call(post(URL + "/" + id + ":verify"), CONFIRMED, 409);
        call(post(URL + "/" + id + ":approve"), CONFIRMED, 200);
        jdbc.update("update safety_resources set verified_at=? where id=?",
                Timestamp.from(Instant.now().minus(Duration.ofDays(200))), id);
        var overdue = call(get(URL), null, 200).get("items").get(0);
        assertTrue(instant(overdue, "verifyDueAt").isBefore(Instant.now()));
        // Overdue contacts stay visible: hiding them could leave users with no contact at all.
        assertTrue(overdue.get("visible").asBoolean());
        assertEquals(List.of("Synthetic line"), publicNames());
        for (String action : List.of(":verify", ":approve"))
            for (String body : List.of("{}", "{\"reviewConfirmed\":false}"))
                call(post(URL + "/" + id + action), body, 400);
        var verified = call(post(URL + "/" + id + ":verify"), CONFIRMED, 200);
        assertTrue(instant(verified, "verifyDueAt").isAfter(Instant.now().plus(Duration.ofDays(179))));

        call(post(URL + "/" + id + ":retire"), "{\"reasonCode\":\"wrong format\"}", 400);
        var retired = call(post(URL + "/" + id + ":retire"), "{\"reasonCode\":\"SERVICE_CLOSED\"}", 200);
        assertFalse(retired.get("visible").asBoolean());
        assertEquals(List.of(), publicNames());
        call(post(URL + "/" + id + ":retire"), "{\"reasonCode\":\"SERVICE_CLOSED\"}", 409);
        call(post(URL + "/" + id + ":verify"), CONFIRMED, 409);
        assertEquals(List.of("SAFETY_RESOURCE_APPROVED/REVIEW_CONFIRMED", "SAFETY_RESOURCE_RETIRED/SERVICE_CLOSED",
                "SAFETY_RESOURCE_VERIFIED/REVIEW_CONFIRMED"), audit(id));

        UUID draft = id(call(post(URL), body("Cancelled", "115", null), 201));
        call(post(URL + "/" + draft + ":retire"), "{\"reasonCode\":\"DRAFT_CANCELLED\"}", 200);
        call(post(URL + "/" + draft + ":approve"), CONFIRMED, 409);
        call(post(URL + "/" + UUID.randomUUID() + ":approve"), CONFIRMED, 404);
    }

    @Test void refusesInvalidContactsAndOtherPermissions() throws Exception {
        for (var change : List.of(Map.entry("resourceType", "SUPPORT"), Map.entry("name", " "), Map.entry("name", "x".repeat(201)),
                Map.entry("contactValue", ""), Map.entry("contactValue", "call us"), Map.entry("contactValue", "12"),
                Map.entry("description", "x".repeat(1001)), Map.entry("sourceUrl", "http://example.test"),
                Map.entry("sourceUrl", "https://"), Map.entry("sourceUrl", "https://exa mple.test"))) {
            var input = input("Synthetic line", "1900 0000", null);
            input.put(change.getKey(), change.getValue());
            call(post(URL), mapper.writeValueAsString(input), 400);
        }
        assertEquals(0, call(get(URL), null, 200).get("items").size());
        var website = input("Synthetic site", null, null);
        website.put("resourceType", "WEBSITE");
        assertTrue(call(post(URL), mapper.writeValueAsString(website), 201).get("contactValue").isNull());

        mvc.perform(get(URL)).andExpect(status().isUnauthorized());
        UUID id = UUID.randomUUID();
        for (var request : List.of(get(URL), post(URL).content(body("x", "115", null)),
                patch(URL + "/" + id).content(body("x", "115", null)), post(URL + "/" + id + ":approve").content(CONFIRMED),
                post(URL + "/" + id + ":verify").content(CONFIRMED),
                post(URL + "/" + id + ":retire").content("{\"reasonCode\":\"SERVICE_CLOSED\"}")))
            mvc.perform(request.contentType("application/json").with(as("knowledge:review"))).andExpect(status().isForbidden());
    }

    private Map<String, Object> input(String name, String contact, UUID replaces) {
        var input = new HashMap<String, Object>();
        input.put("resourceType", "HOTLINE"); input.put("name", name); input.put("contactValue", contact);
        input.put("sourceUrl", "https://example.test/contact"); input.put("replacesId", replaces);
        return input;
    }
    private String body(String name, String contact, UUID replaces) {
        return mapper.writeValueAsString(input(name, contact, replaces));
    }
    private JsonNode call(MockHttpServletRequestBuilder request, String body, int expected) throws Exception {
        if (body != null) request.contentType("application/json").content(body);
        return mapper.readTree(mvc.perform(request.with(as("safety:manage"))).andExpect(status().is(expected))
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }
    private RequestPostProcessor as(String permission) {
        return jwt().jwt(j -> j.subject(admin.toString())).authorities(new SimpleGrantedAuthority(permission));
    }
    private List<String> publicNames() throws Exception {
        var items = mapper.readTree(mvc.perform(get("/api/v1/safety/resources?locale=vi-VN&country=VN"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        return items.valueStream().map(item -> item.get("name").asString()).toList();
    }
    private List<String> audit(UUID id) {
        return jdbc.queryForList("select action||'/'||reason_code from audit_logs where target_type='SAFETY_RESOURCE'"
                + " and target_id=? order by 1", String.class, id);
    }
    private static UUID id(JsonNode node) { return UUID.fromString(node.get("id").asString()); }
    private static Instant instant(JsonNode node, String field) { return Instant.parse(node.get(field).asString()); }
}
