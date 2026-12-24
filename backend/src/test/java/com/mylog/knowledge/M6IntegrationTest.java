package com.mylog.knowledge;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.KnowledgeRetriever;
import com.mylog.identity.application.IdentityStore;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.knowledge.application.KnowledgeService;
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
import org.testcontainers.junit.jupiter.Testcontainers;
import java.sql.Timestamp;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Import({TestcontainersConfiguration.class,M6IntegrationTest.FixedClock.class})
@SpringBootTest(properties={"mylog.identity.enabled=true","spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local","logging.level.root=WARN"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker=true)
class M6IntegrationTest {
    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods=false)
    static class FixedClock {
        @Bean @Primary Clock clockM6() { return Clock.fixed(Instant.parse("2026-10-10T00:00:00Z"),ZoneId.of("UTC")); }
    }
    @Autowired KnowledgeService knowledge;
    @Autowired KnowledgeRetriever retriever;
    @Autowired IdentityStore identity;
    @Autowired UserProfileUseCase profiles;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired JournalService journal;
    @Autowired ObjectMapper mapper;
    @MockitoBean VerificationDelivery delivery;
    private static final Instant NOW=Instant.parse("2026-10-10T00:00:00Z");

    @Test void workflowRetrievalCitationAndAdminPermissionMatrix() throws Exception {
        UUID editor=user(); UUID reviewer=user(); UUID ordinary=user();
        role(reviewer,"ADMIN");
        assertTrue(identity.permissions(reviewer).containsAll(java.util.List.of("knowledge:write","knowledge:review")));
        assertFalse(identity.permissions(ordinary).contains("knowledge:write"));
        var draft=knowledge.create(editor,"mindful-breathing","MINDFULNESS","vi","Reviewed guide",
                "https://example.org/mindfulness","content-team","Bài tập thở",
                "Hít thở chậm trong vài phút.\n\nTạm nghỉ khi cần.",NOW.minusSeconds(60),null);
        assertTrue(retriever.retrieve("MINDFULNESS","vi",3).isEmpty());
        var unchanged=knowledge.updateDraft(editor,draft.itemId(),1,"Bài tập thở",
                "Hít thở chậm trong vài phút.\n\nTạm nghỉ khi cần.");
        assertEquals(draft.checksum(),unchanged.checksum());
        knowledge.submit(editor,draft.itemId(),1);
        assertTrue(retriever.retrieve("MINDFULNESS","vi",3).isEmpty());
        mvc.perform(post("/api/v1/admin/knowledge-items/{id}/versions/1:approve",draft.itemId())
                .with(jwt().jwt(j -> j.subject(editor.toString()))
                        .authorities(new SimpleGrantedAuthority("knowledge:write")))
                .contentType("application/json").content("{\"reviewConfirmed\":true}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/knowledge-items/{id}/versions/1:approve",draft.itemId())
                .with(jwt().jwt(j -> j.subject(reviewer.toString()))
                        .authorities(new SimpleGrantedAuthority("knowledge:review")))
                .contentType("application/json").content("{\"reviewConfirmed\":true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        var passages=retriever.retrieve("MINDFULNESS","vi",3);
        assertEquals(2,passages.size());
        assertEquals(draft.versionId(),passages.getFirst().versionId());
        assertTrue(retriever.retrieve("MINDFULNESS","en",3).isEmpty());
        var future=knowledge.create(editor,"future-mindfulness","MINDFULNESS","vi","Future guide",
                "https://example.org/future","content-team","Bản tương lai","Nội dung tương lai.",
                NOW.plusSeconds(86400),null);
        knowledge.submit(editor,future.itemId(),1);
        knowledge.approve(reviewer,future.itemId(),1,true);
        assertEquals(2,retriever.retrieve("MINDFULNESS","vi",3).size());
        mvc.perform(get("/api/v1/recommendations?topicCode=MINDFULNESS")
                .with(jwt().jwt(j -> j.subject(ordinary.toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.excerpts[0].citation.versionId").value(draft.versionId().toString()));
        assertThrows(org.springframework.dao.DataAccessException.class,() -> jdbc.update(
                "update knowledge_versions set content='tampered' where id=?",draft.versionId()));
        assertThrows(org.springframework.dao.DataAccessException.class,() -> jdbc.update("""
                insert into knowledge_chunks(id,knowledge_version_id,chunk_index,content,token_count,created_at)
                values (?,?,99,'unreviewed',1,?)
                """,UUID.randomUUID(),draft.versionId(),Timestamp.from(NOW)));
        assertThrows(org.springframework.dao.DataAccessException.class,() -> jdbc.update(
                "update knowledge_items set source_url='https://evil.example' where id=?",draft.itemId()));
        knowledge.archive(reviewer,draft.itemId(),1,"RETIRED");
        assertTrue(retriever.retrieve("MINDFULNESS","vi",3).isEmpty());
        assertEquals(1,jdbc.queryForObject("select count(*) from audit_logs where target_id=? and action='KNOWLEDGE_APPROVED'",
                Integer.class,draft.itemId()));
        assertEquals(1,jdbc.queryForObject("select count(*) from audit_logs where target_id=? and action='KNOWLEDGE_ARCHIVED'",
                Integer.class,draft.itemId()));

        mvc.perform(get("/api/v1/admin/users")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/users").with(jwt().jwt(j -> j.subject(ordinary.toString()))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users").with(jwt().jwt(j -> j.subject(reviewer.toString()))
                .authorities(new SimpleGrantedAuthority("users:read-metadata"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").exists())
                .andExpect(jsonPath("$.items[0].email").doesNotExist());
        mvc.perform(get("/api/v1/admin/dashboard").with(jwt().jwt(j -> j.subject(reviewer.toString()))
                .authorities(new SimpleGrantedAuthority("admin:dashboard"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.suppressed").value(true))
                .andExpect(jsonPath("$.activeUsers").isEmpty());
        mvc.perform(post("/api/v1/admin/users/{id}:suspend",ordinary)
                .with(jwt().jwt(j -> j.subject(reviewer.toString()))
                        .authorities(new SimpleGrantedAuthority("users:suspend")))
                .contentType("application/json").content("{\"reasonCode\":\"ABUSE_REVIEW\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SUSPENDED"));
        mvc.perform(post("/api/v1/admin/users/{id}:restore",ordinary)
                .with(jwt().jwt(j -> j.subject(reviewer.toString()))
                        .authorities(new SimpleGrantedAuthority("users:suspend")))
                .contentType("application/json").content("{\"reasonCode\":\"REVIEW_CLEARED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));

        UUID entryId=journal.create(ordinary,new CreateJournalEntryCommand("Synthetic entry",
                mapper.readTree("{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Synthetic\"}]}]}"),
                null,NOW,"Asia/Ho_Chi_Minh",null,null,null,null,null),
                "m6-entry-"+UUID.randomUUID()).id();
        jdbc.update("update journal_entries set analysis_status='ANALYSIS_FAILED' where id=?",entryId);
        UUID jobId=UUID.randomUUID();
        jdbc.update("""
                insert into ai_jobs(id,job_type,aggregate_type,aggregate_id,user_id,status,priority,attempt,
                    max_attempts,available_at,idempotency_key,payload,payload_version,last_error_code,
                    last_error_summary,created_at,finished_at)
                values (?,'JOURNAL_ANALYSIS','JOURNAL_ENTRY',?,?,'DEAD',100,3,3,?,
                    ?,cast(? as jsonb),1,'PROVIDER_UNAVAILABLE','raw sensitive failure',?,?)
                """,jobId,entryId,ordinary,Timestamp.from(NOW.minusSeconds(120)),
                "m6-job-"+jobId,"{\"contentVersion\":1,\"secret\":\"do-not-return\"}",Timestamp.from(NOW.minusSeconds(120)),
                Timestamp.from(NOW.minusSeconds(120)));
        mvc.perform(get("/api/v1/admin/ai-jobs")
                .with(jwt().jwt(j -> j.subject(reviewer.toString()))
                        .authorities(new SimpleGrantedAuthority("jobs:read"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].errorCode").value("PROVIDER_UNAVAILABLE"))
                .andExpect(result -> {
                    String body=result.getResponse().getContentAsString();
                    assertFalse(body.contains("do-not-return"));
                    assertFalse(body.contains("raw sensitive failure"));
                });
        mvc.perform(post("/api/v1/admin/ai-jobs/{id}:retry",jobId)
                .with(jwt().jwt(j -> j.subject(ordinary.toString()))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/ai-jobs/{id}:retry",jobId)
                .with(jwt().jwt(j -> j.subject(reviewer.toString()))
                        .authorities(new SimpleGrantedAuthority("jobs:retry"))))
                .andExpect(status().isAccepted());
        assertEquals("PENDING",jdbc.queryForObject("select status from ai_jobs where id=?",String.class,jobId));
        assertEquals("PENDING",jdbc.queryForObject("select analysis_status from journal_entries where id=?",String.class,entryId));
        assertEquals(1,jdbc.queryForObject("select count(*) from audit_logs where action='AI_JOB_RETRIED' and target_id=?",
                Integer.class,jobId));
        jdbc.update("delete from users where id=?",editor);
        jdbc.update("delete from users where id=?",reviewer);
        assertEquals("Hít thở chậm trong vài phút.\n\nTạm nghỉ khi cần.",knowledge.get(draft.itemId(),1).content());
        assertEquals(2,jdbc.queryForObject("select count(*) from knowledge_chunks where knowledge_version_id=?",
                Integer.class,draft.versionId()));
    }

    @Test void adminApprovesOwnVersionOnlyAfterConfirmingTheCheck() throws Exception {
        UUID admin=user(); role(admin,"ADMIN");
        var draft=knowledge.create(admin,"self-reviewed-"+UUID.randomUUID(),"SELF_REVIEW","vi","Synthetic guide",
                "https://example.org/self","content-team","Bài tự duyệt","Nội dung giả lập.",NOW.minusSeconds(60),null);
        var approve="/api/v1/admin/knowledge-items/"+draft.itemId()+"/versions/1:approve";
        var asAdmin=jwt().jwt(j -> j.subject(admin.toString())).authorities(new SimpleGrantedAuthority("knowledge:review"));
        mvc.perform(post(approve).with(asAdmin).contentType("application/json").content("{\"reviewConfirmed\":true}"))
                .andExpect(status().isConflict());
        knowledge.submit(admin,draft.itemId(),1);
        mvc.perform(post(approve).with(asAdmin)).andExpect(status().isBadRequest());
        for (String body : new String[] {"{}","{\"reviewConfirmed\":null}","{\"reviewConfirmed\":false}"})
            mvc.perform(post(approve).with(asAdmin).contentType("application/json").content(body))
                    .andExpect(status().isBadRequest());
        assertEquals("IN_REVIEW",knowledge.get(draft.itemId(),1).status());
        mvc.perform(post(approve).with(asAdmin).contentType("application/json").content("{\"reviewConfirmed\":true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        assertEquals(1,jdbc.queryForObject("select count(*) from knowledge_versions where id=? and created_by=? and approved_by=?",
                Integer.class,draft.versionId(),admin,admin));
        assertEquals(java.util.List.of("REVIEW_CONFIRMED"),jdbc.queryForList(
                "select reason_code from audit_logs where target_id=? and action='KNOWLEDGE_APPROVED' and actor_user_id=?",
                String.class,draft.itemId(),admin));
    }

    @Test void adminListShowsOneRowPerItemByNewestMatchingVersion() throws Exception {
        UUID admin=user(); String topic="LIST_"+UUID.randomUUID().toString().substring(0,8).toUpperCase();
        var first=article(admin,topic); var second=article(admin,topic); var third=article(admin,topic);
        // first: v1 approved, v2 rejected, v3 draft. second: v1 rejected, v2 in review, v3 draft. third: v1 approved then archived.
        knowledge.submit(admin,first.itemId(),1); knowledge.approve(admin,first.itemId(),1,true);
        knowledge.revise(admin,first.itemId(),"Bản hai","Nội dung hai.",null,null);
        knowledge.submit(admin,first.itemId(),2);
        assertThrows(com.mylog.platform.web.ConflictException.class,() -> knowledge.approve(admin,first.itemId(),2,true));
        knowledge.reject(admin,first.itemId(),2,"POLICY_MISMATCH"); knowledge.revise(admin,first.itemId(),"Bản ba","Nội dung ba.",null,null);
        knowledge.submit(admin,second.itemId(),1); knowledge.reject(admin,second.itemId(),1,"INACCURATE_SOURCE");
        knowledge.revise(admin,second.itemId(),"Bản hai","Nội dung hai.",null,null); knowledge.submit(admin,second.itemId(),2);
        knowledge.revise(admin,second.itemId(),"Bản ba","Nội dung ba.",null,null);
        knowledge.submit(admin,third.itemId(),1); knowledge.approve(admin,third.itemId(),1,true);
        knowledge.archive(admin,third.itemId(),1,"OUTDATED_CONTENT");

        assertEquals(java.util.List.of(row(third,1,"ARCHIVED",1,null),row(second,3,"DRAFT",3,null),row(first,3,"DRAFT",3,1)),
                rows(null,topic));
        assertEquals(java.util.List.of(row(first,1,"APPROVED",3,1)),rows("APPROVED",topic));
        assertEquals(java.util.List.of(row(second,2,"IN_REVIEW",3,null)),rows("IN_REVIEW",topic));
        assertEquals(java.util.List.of(),rows("REJECTED",topic));
        assertEquals(java.util.List.of(row(third,1,"ARCHIVED",1,null)),rows("ARCHIVED",topic));

        String url="/api/v1/admin/knowledge-items"; var id=jwt().jwt(j -> j.subject(admin.toString()));
        for (String permission : new String[] {"knowledge:write","knowledge:review"})
            mvc.perform(get(url).param("topicCode",topic).param("limit","2").with(id.authorities(new SimpleGrantedAuthority(permission))))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(2))
                    .andExpect(jsonPath("$.items[0].itemId").value(third.itemId().toString()))
                    .andExpect(jsonPath("$.items[0].updatedAt").value("2026-10-10T00:00:00Z"))
                    .andExpect(jsonPath("$.items[0].content").doesNotExist())
                    .andExpect(jsonPath("$.nextCursor").value(second.itemId().toString()));
        var write=id.authorities(new SimpleGrantedAuthority("knowledge:write"));
        mvc.perform(get(url).param("topicCode",topic).param("limit","1").param("cursor",second.itemId().toString()).with(write))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].itemId").value(first.itemId().toString()))
                .andExpect(jsonPath("$.nextCursor").isEmpty());
        for (String query : new String[] {"?status=LIVE","?topicCode=bad-topic","?limit=0","?limit=101","?cursor=x"})
            mvc.perform(get(java.net.URI.create(url+query)).with(write)).andExpect(status().isBadRequest());

        mvc.perform(get(url+"/{id}/versions",second.itemId()).with(write)).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].version").value(org.hamcrest.Matchers.contains(3,2,1)))
                .andExpect(jsonPath("$.items[2].reasonCode").value("INACCURATE_SOURCE"))
                .andExpect(jsonPath("$.items[0].content").doesNotExist());
        mvc.perform(get(url+"/{id}/versions",UUID.randomUUID()).with(write)).andExpect(status().isNotFound());
        mvc.perform(get(url+"/{id}/versions/1",first.itemId()).with(write)).andExpect(status().isOk())
                .andExpect(jsonPath("$.sourceName").value("Synthetic guide"))
                .andExpect(jsonPath("$.sourceUrl").value("https://example.org/list"));
        var other=id.authorities(new SimpleGrantedAuthority("users:read-metadata"));
        mvc.perform(get(url).with(other)).andExpect(status().isForbidden());
        mvc.perform(get(url+"/{id}/versions",first.itemId()).with(other)).andExpect(status().isForbidden());
    }
    private com.mylog.knowledge.application.query.KnowledgeVersionView article(UUID admin,String topic) {
        return knowledge.create(admin,"list-"+UUID.randomUUID(),topic,"vi","Synthetic guide","https://example.org/list",
                "content-team","Bản một","Nội dung một.",null,null);
    }
    private static java.util.List<Object> row(com.mylog.knowledge.application.query.KnowledgeVersionView item,int version,
                                              String status,int latest,Integer approved) {
        return java.util.Arrays.asList(item.itemId(),version,status,latest,approved);
    }
    private java.util.List<java.util.List<Object>> rows(String status,String topic) {
        return knowledge.list(status,topic,null,20).items().stream().map(i -> java.util.Arrays.<Object>asList(
                i.itemId(),i.version(),i.status(),i.latestVersion(),i.approvedVersion())).toList();
    }

    private UUID user() {
        UUID id=UUID.randomUUID(); String email="m6-"+id+"@example.test";
        var encrypted=cipher.encrypt("users.email",id,id,email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """,id,cipher.lookupHash(email),encrypted.ciphertext(),encrypted.iv(),encrypted.wrappedKey(),
                encrypted.keyVersion(),Timestamp.from(NOW),Timestamp.from(NOW));
        profiles.createDefault(id,"Asia/Ho_Chi_Minh","vi","v1","v1",NOW);
        return id;
    }
    private void role(UUID user,String code) {
        jdbc.update("insert into user_roles(user_id,role_id,assigned_at) select ?,id,? from roles where code=?",
                user,Timestamp.from(NOW),code);
    }
}
