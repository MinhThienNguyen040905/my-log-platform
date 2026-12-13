package com.mylog.analysis;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.JourneyReadService;
import com.mylog.analysis.application.TopicGroupStore;
import com.mylog.analysis.application.TopicGroupingService;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Journey grouping (B2) with fake reader, embedder and provider against PostgreSQL. Synthetic data only. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.patterns.extractor=fake",
        "mylog.journey.embedding.provider=fake", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class TopicGroupingIntegrationTest {
    static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired JourneyReadService reader;
    @Autowired TopicGroupingService grouping;
    @Autowired TopicGroupStore groups;
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @MockitoBean VerificationDelivery delivery;

    @Test void readThenGroupStoresEncryptedGroupsOriginsAndContextVectors() throws Exception {
        UUID user = user();
        entry(user, "Sáng họp với sếp, mệt quá.", 3);
        entry(user, "Lại họp với sếp, căng thẳng.", 1);
        entry(user, "Chiều đi chạy bộ thấy thoải mái hẳn.", 2);
        consent(user);
        reader.readRecent(user, today(), 40);

        var summary = grouping.run(user, today());
        assertEquals("OK", summary.status());
        assertEquals(3, summary.assigned());
        assertEquals(2, summary.newGroups());

        var row = jdbc.queryForMap("select id, encrypted_name, name_iv, name_wrapped_key, name_key_version from topic_groups"
                + " where user_id=? order by created_at, id limit 1", user);
        byte[] name = (byte[]) row.get("encrypted_name");
        assertFalse(new String(name, StandardCharsets.UTF_8).contains("họp"), "group names are encrypted");
        assertEquals("họp với sếp", cipher.decrypt("topic_groups.name", user, (UUID) row.get("id"),
                new SensitiveDataCipher.Encrypted(name, (byte[]) row.get("name_iv"), (byte[]) row.get("name_wrapped_key"),
                        (String) row.get("name_key_version"))));
        assertEquals(0, count("entry_topic_signals where user_id=? and (group_id is null or origin_group_id<>group_id)", user));
        assertEquals(0, count("entry_topic_signals where user_id=? and embedding is null", user),
                "context vectors kept for later merges");
        assertEquals(List.of("họp với sếp", "chạy bộ"),
                groups.load(user).groups().stream().map(TopicGroupStore.Group::name).toList());
        assertEquals("NOTHING_TO_DO", grouping.run(user, today()).status());
        assertTrue(count("ai_usage_records where operation in ('TOPIC_GROUPING','TOPIC_MERGE') and provider='fake'") >= 1);
    }

    @Test void mergeRepointsMembersKeepsOriginsAndRecordsDatedEvents() throws Exception {
        UUID user = user();
        entry(user, "Sáng họp với sếp, mệt quá.", 3);
        entry(user, "Chiều đi chạy bộ thấy thoải mái hẳn.", 2);
        consent(user);
        reader.readRecent(user, today(), 40);
        grouping.run(user, today());
        var state = groups.load(user);
        UUID older = state.groups().get(0).id(), newer = state.groups().get(1).id();

        LocalDate on = today();
        groups.apply(user, new TopicGroupStore.Changes(on, List.of(), List.of(), List.of(),
                List.of(new TopicGroupStore.MergeGroups(newer, older)),
                List.of(new TopicGroupStore.Rename(older, "họp với sếp", "công việc và vận động"))), Instant.now());

        var after = groups.load(user);
        assertEquals("công việc và vận động", after.groups().get(0).name());
        assertEquals("MERGED", after.groups().get(1).status());
        assertEquals(older, after.groups().get(1).mergedIntoId());
        assertTrue(after.members().stream().allMatch(m -> older.equals(m.groupId())));
        assertEquals(1, count("entry_topic_signals where user_id=? and origin_group_id=?", user, newer), "origin kept");
        var events = jdbc.queryForList("select event_type, target_group_id, effective_on, encrypted_old_name from topic_group_events"
                + " where user_id=? order by created_at, id", user);
        assertEquals("MERGE", events.get(0).get("event_type"));
        assertEquals(older, events.get(0).get("target_group_id"));
        assertNull(events.get(0).get("encrypted_old_name"));
        assertEquals("RENAME", events.get(1).get("event_type"));
        assertNotNull(events.get(1).get("encrypted_old_name"));
        assertEquals(java.sql.Date.valueOf(on), events.get(1).get("effective_on"));

        // A stale merge of a group that is no longer active changes nothing.
        groups.apply(user, new TopicGroupStore.Changes(on, List.of(), List.of(), List.of(),
                List.of(new TopicGroupStore.MergeGroups(newer, older)), List.of()), Instant.now());
        assertEquals(2, count("topic_group_events where user_id=?", user));
    }

    @Test void anotherUsersGroupCannotBeUsed() throws Exception {
        UUID user = user(), other = user();
        entry(user, "Sáng họp với sếp, mệt quá.", 1);
        entry(other, "Chiều đi chạy bộ thấy thoải mái hẳn.", 1);
        consent(user);
        consent(other);
        reader.readRecent(user, today(), 40);
        reader.readRecent(other, today(), 40);
        grouping.run(other, today());
        UUID othersGroup = groups.load(other).groups().getFirst().id();
        UUID mySignal = groups.load(user).members().getFirst().signalId();

        groups.apply(user, new TopicGroupStore.Changes(today(), List.of(), List.of(new TopicGroupStore.Assign(mySignal, othersGroup)),
                List.of(), List.of(), List.of()), Instant.now());
        assertNull(groups.load(user).members().getFirst().groupId());
    }

    @Test void topicsOfRiskyEntriesAreNotGrouped() throws Exception {
        UUID user = user();
        UUID risky = entry(user, "Sáng họp với sếp, mệt quá.", 1);
        consent(user);
        reader.readRecent(user, today(), 40);
        jdbc.update("update journal_entries set risk_level='HIGH' where id=?", risky);
        assertEquals("NOTHING_TO_DO", grouping.run(user, today()).status());
        assertEquals(0, count("topic_groups where user_id=?", user));
    }

    // ---- fixtures ------------------------------------------------------------------------------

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
                "grouping-" + UUID.randomUUID()).id();
        jdbc.update("update journal_entries set risk_level='NORMAL' where id=?", id);
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "journey-group-" + id + "@example.test";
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

    private int count(String where, Object... args) {
        return jdbc.queryForObject("select count(*) from " + where, Integer.class, args);
    }
}
