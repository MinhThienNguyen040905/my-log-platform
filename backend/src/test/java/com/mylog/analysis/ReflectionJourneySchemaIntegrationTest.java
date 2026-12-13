package com.mylog.analysis;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.JourneyConsent;
import com.mylog.analysis.application.TopicDataStore;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collections;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** V25 reflection-journey tables: constraints, cascades, consent scope and topic purge. Synthetic data only. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class ReflectionJourneySchemaIntegrationTest {
    static final Instant NOW = Instant.parse("2026-12-13T10:00:00Z");
    static final byte[] BYTES = {1};
    static final String[] NEW_TABLES = {"topic_groups", "entry_topic_signals", "topic_group_events", "faded_checks",
            "pattern_recognition_topic_evidence", "pattern_recognition_progress"};

    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase users;
    @Autowired TopicDataStore topics;
    @MockitoBean VerificationDelivery delivery;

    @Test void newTablesAreLockedDownForDirectDatabaseApis() {
        for (String table : NEW_TABLES) {
            assertTrue(jdbc.queryForObject("select relrowsecurity from pg_class where relname=?", Boolean.class, table),
                    table + " has row level security");
            for (String role : new String[] {"anon", "authenticated"}) {
                Boolean exists = jdbc.queryForObject("select exists(select 1 from pg_roles where rolname=?)", Boolean.class, role);
                if (Boolean.TRUE.equals(exists))
                    assertFalse(jdbc.queryForObject("select has_table_privilege(?, ?, 'SELECT')", Boolean.class, role, table),
                            role + " cannot read " + table);
            }
        }
    }

    @Test void existingThinkingCardsDefaultToThinkingType() {
        UUID user = user();
        UUID card = thinkingCard(user, "RUMINATION");
        assertEquals("THINKING", jdbc.queryForObject("select card_type from pattern_recognitions where id=?", String.class, card));
    }

    @Test void cardTypesCarryTheirOwnFields() {
        UUID user = user();
        UUID group = group(user);
        journeyCard(user, "EMOTION_LINK", "NEG", group, null, null);           // negative link without a thinking code
        UUID other = group(user);
        journeyCard(user, "EMOTION_LINK", "NEG", other, "CATASTROPHIZING", null); // negative link with a code
        assertThrows(DataAccessException.class, () -> journeyCard(user, "EMOTION_LINK", "POS", group(user), "RUMINATION", null),
                "a positive link has no thinking code");
        assertThrows(DataAccessException.class, () -> journeyCard(user, "EMOTION_LINK", null, group(user), null, null),
                "a link has a direction");
        assertThrows(DataAccessException.class, () -> journeyCard(user, "FADED", null, group(user), null, null),
                "FADED needs its silence");
        journeyCard(user, "FADED", null, group(user), null, 30);
        assertThrows(DataAccessException.class, () -> journeyCard(user, "FADED", "POS", group(user), null, 30),
                "FADED has no direction");
        assertThrows(DataAccessException.class, () -> jdbc.update(
                "update pattern_recognitions set topic_group_id=? where id=?", group(user), thinkingCard(user, "AVOIDANCE")),
                "a thinking card has no topic group");
        assertThrows(DataAccessException.class, () -> jdbc.update("""
                insert into pattern_recognitions(id,user_id,taxonomy_version,period_start,period_end,timezone,status,
                    entry_count,week_count,encrypted_narrative,narrative_iv,narrative_wrapped_key,narrative_key_version,
                    generated_by,created_at,updated_at)
                values (?,?,'tp-v1.jr1',?,?,'Asia/Ho_Chi_Minh','ACTIVE',3,2,?,?,?,'synthetic','TEMPLATE',?,?)
                """, UUID.randomUUID(), user, LocalDate.of(2026, 11, 14), LocalDate.of(2026, 12, 13), BYTES, BYTES, BYTES,
                Timestamp.from(NOW), Timestamp.from(NOW)), "a thinking card keeps its code");
    }

    @Test void oneLiveCardPerTopicGroupAndPerCodeAcrossTypes() {
        UUID user = user();
        UUID group = group(user);
        UUID first = journeyCard(user, "EMOTION_LINK", "NEG", group, null, null);
        assertThrows(DataAccessException.class, () -> journeyCard(user, "FADED", null, group, null, 25));
        jdbc.update("update pattern_recognitions set status='SUPERSEDED', superseded_at=? where id=?", Timestamp.from(NOW), first);
        journeyCard(user, "FADED", null, group, null, 25);

        thinkingCard(user, "SELF_LABELING");
        assertThrows(DataAccessException.class, () -> journeyCard(user, "EMOTION_LINK", "NEG", group(user), "SELF_LABELING", null),
                "a code has one live card whatever its type");
    }

    @Test void topicSignalsCheckValencePositionAndEmbeddingSize() {
        UUID user = user();
        UUID entry = entry(user);
        UUID extraction = extraction(user, entry);
        UUID signal = topicSignal(extraction, user, entry, 0, -2, null);
        assertThrows(DataAccessException.class, () -> topicSignal(extraction, user, entry, 0, 1, null), "one row per position");
        assertThrows(DataAccessException.class, () -> topicSignal(extraction, user, entry, 1, 3, null), "valence is -2..2");
        jdbc.update("update entry_topic_signals set embedding=cast(? as vector) where id=?", vector(1024), signal);
        assertThrows(DataAccessException.class, () -> jdbc.update(
                "update entry_topic_signals set embedding=cast(? as vector) where id=?", vector(768), signal),
                "bge-m3 embeddings have 1024 dimensions");
        assertThrows(DataAccessException.class, () -> jdbc.update(
                "update entry_pattern_extractions set entry_valence=5 where id=?", extraction));
    }

    @Test void groupsAreMergedNeverSplitAndEventsAreConsistent() {
        UUID user = user();
        UUID older = group(user);
        UUID newer = group(user);
        assertThrows(DataAccessException.class, () -> jdbc.update(
                "update topic_groups set status='MERGED' where id=?", newer), "a merged group names where it went");
        assertThrows(DataAccessException.class, () -> jdbc.update(
                "update topic_groups set status='MERGED', merged_into_id=id, merged_at=? where id=?", Timestamp.from(NOW), newer));
        jdbc.update("update topic_groups set status='MERGED', merged_into_id=?, merged_at=? where id=?",
                older, Timestamp.from(NOW), newer);
        event(user, newer, "MERGE", older, false);
        event(user, older, "RENAME", null, true);
        assertThrows(DataAccessException.class, () -> event(user, older, "MERGE", null, false), "a merge has a target");
        assertThrows(DataAccessException.class, () -> event(user, older, "RENAME", null, false), "a rename keeps the old name");
        // Deleting the group that absorbed another takes the absorbed group with it.
        jdbc.update("delete from topic_groups where id=?", older);
        assertEquals(0, count("topic_groups where id=?", newer));
        assertEquals(0, count("topic_group_events where user_id=?", user));
    }

    @Test void progressCountsAreConsistent() {
        UUID user = user();
        UUID card = journeyCard(user, "EMOTION_LINK", "NEG", group(user), null, null);
        progress(card, user, 5, 8, 1, 5);
        assertThrows(DataAccessException.class, () -> progress(card, user, 1, 1, 0, 0), "one row per card");
        assertThrows(DataAccessException.class, () -> progress(
                journeyCard(user, "EMOTION_LINK", "NEG", group(user), null, null), user, 6, 5, 0, 0), "hits never exceed total");
    }

    @Test void deletingAnEntryRemovesItsTopicSignalsAndEvidenceButKeepsTheCard() {
        UUID user = user();
        UUID entry = entry(user);
        UUID group = group(user);
        UUID signal = topicSignal(extraction(user, entry), user, entry, 0, -1, group);
        UUID card = journeyCard(user, "EMOTION_LINK", "NEG", group, null, null);
        jdbc.update("insert into pattern_recognition_topic_evidence(recognition_id,topic_signal_id,shown_as_quote) values (?,?,true)",
                card, signal);
        jdbc.update("delete from journal_entries where id=?", entry);
        assertEquals(0, count("entry_topic_signals where id=?", signal));
        assertEquals(0, count("pattern_recognition_topic_evidence where recognition_id=?", card));
        assertEquals(1, count("pattern_recognitions where id=?", card));
        assertEquals(1, count("topic_groups where id=?", group));
    }

    @Test void purgeDeletesTopicDataKeepsCardsAndMarksEntriesForRereading() {
        UUID user = user();
        UUID bystander = user();
        UUID entry = entry(user);
        UUID extraction = extraction(user, entry);
        UUID group = group(user);
        UUID signal = topicSignal(extraction, user, entry, 0, -1, group);
        jdbc.update("update entry_topic_signals set embedding=cast(? as vector) where id=?", vector(1024), signal);
        jdbc.update("update entry_pattern_extractions set topics_stored=true where id=?", extraction);
        event(user, group, "RENAME", null, true);
        fadedCheck(group, user);
        UUID card = journeyCard(user, "EMOTION_LINK", "NEG", group, null, null);
        jdbc.update("insert into pattern_recognition_topic_evidence(recognition_id,topic_signal_id) values (?,?)", card, signal);
        progress(card, user, 4, 6, 1, 4);
        UUID otherEntry = entry(bystander);
        UUID otherGroup = group(bystander);
        topicSignal(extraction(bystander, otherEntry), bystander, otherEntry, 0, 1, otherGroup);
        assertTrue(topics.hasTopicData(user));

        TopicDataStore.Purged purged = topics.purge(user);

        assertEquals(1, purged.topicSignals());
        assertEquals(1, purged.groups());
        assertFalse(topics.hasTopicData(user));
        for (String table : new String[] {"entry_topic_signals", "topic_groups", "topic_group_events", "faded_checks"})
            assertEquals(0, count(table + " where user_id=?", user), table);
        assertEquals(0, count("pattern_recognition_topic_evidence where recognition_id=?", card));
        assertEquals(1, count("pattern_recognitions where id=?", card), "the card keeps its feedback and plan");
        assertNull(jdbc.queryForObject("select topic_group_id from pattern_recognitions where id=?", UUID.class, card));
        assertEquals(1, count("pattern_recognition_progress where recognition_id=?", card));
        assertEquals(1, count("entry_pattern_extractions where id=? and not topics_stored", extraction));
        assertEquals(1, count("entry_topic_signals where user_id=?", bystander), "other users are untouched");
        assertEquals(1, count("topic_groups where user_id=?", bystander));
    }

    @Test void deletingTheUserRemovesEverything() {
        UUID user = user();
        UUID entry = entry(user);
        UUID group = group(user);
        UUID signal = topicSignal(extraction(user, entry), user, entry, 0, 1, group);
        event(user, group, "RENAME", null, true);
        fadedCheck(group, user);
        UUID card = journeyCard(user, "FADED", null, group, null, 40);
        jdbc.update("insert into pattern_recognition_topic_evidence(recognition_id,topic_signal_id) values (?,?)", card, signal);
        progress(card, user, 0, 0, 0, 0);
        jdbc.update("delete from users where id=?", user);
        for (String table : new String[] {"entry_topic_signals", "topic_groups", "topic_group_events", "faded_checks",
                "pattern_recognitions", "pattern_recognition_progress"})
            assertEquals(0, count(table + " where user_id=?", user), table);
    }

    @Test void journeyScopeNeedsTheNewDocumentVersion() {
        UUID user = user();
        assertEquals(JourneyConsent.Scope.NONE, JourneyConsent.scope(users.consents(user)));
        // Explicit, increasing times: decisions in the same millisecond have no defined order.
        decide(user, "v1", true, "2099-01-01T00:00:00Z");
        assertEquals(JourneyConsent.Scope.THINKING_ONLY, JourneyConsent.scope(users.consents(user)),
                "an agreement to the older wording keeps the thinking-pattern part only");
        decide(user, JourneyConsent.DOCUMENT_VERSION, true, "2099-01-02T00:00:00Z");
        assertEquals(JourneyConsent.Scope.JOURNEY, JourneyConsent.scope(users.consents(user)));
        decide(user, JourneyConsent.DOCUMENT_VERSION, false, "2099-01-03T00:00:00Z");
        assertEquals(JourneyConsent.Scope.NONE, JourneyConsent.scope(users.consents(user)));
    }

    private void decide(UUID user, String version, boolean granted, String at) {
        jdbc.update("""
                insert into user_consents(id,user_id,consent_type,document_version,granted,source,decided_at)
                values (?,?,'THINKING_PATTERNS',?,?,'SETTINGS',cast(? as timestamptz))
                """, UUID.randomUUID(), user, version, granted, at);
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private UUID group(UUID user) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into topic_groups(id,user_id,encrypted_name,name_iv,name_wrapped_key,name_key_version,status,
                    created_at,updated_at) values (?,?,?,?,?,'synthetic','ACTIVE',?,?)
                """, id, user, BYTES, BYTES, BYTES, Timestamp.from(NOW), Timestamp.from(NOW));
        return id;
    }

    private void event(UUID user, UUID group, String type, UUID target, boolean oldName) {
        byte[] name = oldName ? BYTES : null;
        jdbc.update("""
                insert into topic_group_events(id,user_id,group_id,event_type,target_group_id,effective_on,
                    encrypted_old_name,old_name_iv,old_name_wrapped_key,old_name_key_version,created_at)
                values (?,?,?,?,?,?,?,?,?,?,?)
                """, UUID.randomUUID(), user, group, type, target, LocalDate.of(2026, 12, 13), name, name, name,
                oldName ? "synthetic" : null, Timestamp.from(NOW));
    }

    private void fadedCheck(UUID group, UUID user) {
        jdbc.update("""
                insert into faded_checks(group_id,last_mention_on,user_id,checked_on,kind,still_mentioned,prompt_version,created_at)
                values (?,?,?,?,'ROUTINE',false,'jr-faded-v2',?)
                """, group, LocalDate.of(2026, 11, 1), user, LocalDate.of(2026, 12, 13), Timestamp.from(NOW));
    }

    private void progress(UUID card, UUID user, int beforeHits, int beforeTotal, int afterHits, int afterTotal) {
        jdbc.update("""
                insert into pattern_recognition_progress(recognition_id,user_id,checked_on,verdict,before_hits,before_total,
                    after_hits,after_total,p_value,final,updated_at) values (?,?,?,'CHUA_DU',?,?,?,?,null,false,?)
                """, card, user, LocalDate.of(2026, 12, 13), beforeHits, beforeTotal, afterHits, afterTotal, Timestamp.from(NOW));
    }

    private UUID extraction(UUID user, UUID entry) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into entry_pattern_extractions(id,user_id,journal_entry_id,content_version,taxonomy_version,
                    signal_count,extractor_provider,extractor_model,extractor_version,created_at,entry_valence)
                values (?,?,?,1,'tp-v1.jr1',0,'fake','synthetic','jr-read-v1',?,-1)
                """, id, user, entry, Timestamp.from(NOW));
        return id;
    }

    private UUID topicSignal(UUID extraction, UUID user, UUID entry, int position, int valence, UUID group) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into entry_topic_signals(id,extraction_id,user_id,journal_entry_id,position,valence,
                    encrypted_subject,subject_iv,subject_wrapped_key,subject_key_version,subject_hmac,
                    encrypted_quote,quote_iv,quote_wrapped_key,quote_key_version,origin_group_id,group_id,created_at)
                values (?,?,?,?,?,?,?,?,?,'synthetic',?,?,?,?,'synthetic',?,?,?)
                """, id, extraction, user, entry, position, valence, BYTES, BYTES, BYTES, cipher.lookupHash("họp nhóm"),
                BYTES, BYTES, BYTES, group, group, Timestamp.from(NOW));
        return id;
    }

    private UUID thinkingCard(UUID user, String code) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into pattern_recognitions(id,user_id,pattern_code,taxonomy_version,period_start,period_end,timezone,
                    status,entry_count,week_count,average_confidence,encrypted_narrative,narrative_iv,narrative_wrapped_key,
                    narrative_key_version,generated_by,created_at,updated_at)
                values (?,?,?,'tp-v1',?,?,'Asia/Ho_Chi_Minh','ACTIVE',3,2,0.8,?,?,?,'synthetic','TEMPLATE',?,?)
                """, id, user, code, LocalDate.of(2026, 11, 14), LocalDate.of(2026, 12, 13),
                BYTES, BYTES, BYTES, Timestamp.from(NOW), Timestamp.from(NOW));
        return id;
    }

    private UUID journeyCard(UUID user, String type, String direction, UUID group, String code, Integer silenceDays) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into pattern_recognitions(id,user_id,card_type,direction,topic_group_id,pattern_code,average_confidence,
                    encrypted_topic_label,topic_label_iv,topic_label_wrapped_key,topic_label_key_version,hit_count,base_rate,
                    silence_days,taxonomy_version,period_start,period_end,timezone,status,entry_count,week_count,
                    encrypted_narrative,narrative_iv,narrative_wrapped_key,narrative_key_version,generated_by,created_at,updated_at)
                values (?,?,?,?,?,?,?,?,?,?,'synthetic',?,?,?,'tp-v1.jr1',?,?,'Asia/Ho_Chi_Minh','ACTIVE',5,4,?,?,?,
                    'synthetic','TEMPLATE',?,?)
                """, id, user, type, direction, group, code, code == null ? null : new java.math.BigDecimal("0.8"),
                BYTES, BYTES, BYTES, "FADED".equals(type) ? null : 4, "FADED".equals(type) ? null : new java.math.BigDecimal("0.2"),
                silenceDays, LocalDate.of(2026, 11, 14), LocalDate.of(2026, 12, 13), BYTES, BYTES, BYTES,
                Timestamp.from(NOW), Timestamp.from(NOW));
        return id;
    }

    private UUID entry(UUID user) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into journal_entries(id,user_id,encrypted_payload,payload_iv,wrapped_data_key,
                    encryption_key_version,content_format_version,occurred_at,local_date,timezone,
                    entry_status,risk_level,analysis_status,content_version,created_at,updated_at)
                values (?,?,?,?,?,'synthetic',1,?,?,'Asia/Ho_Chi_Minh','SAVED','NORMAL','PENDING',1,?,?)
                """, id, user, BYTES, BYTES, BYTES, Timestamp.from(NOW), LocalDate.of(2026, 12, 12),
                Timestamp.from(NOW), Timestamp.from(NOW));
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "journey-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(),
                encrypted.wrappedKey(), encrypted.keyVersion(), Timestamp.from(NOW), Timestamp.from(NOW));
        users.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", NOW);
        return id;
    }

    private static String vector(int dimensions) {
        return "[" + String.join(",", Collections.nCopies(dimensions, "0.01")) + "]";
    }

    private int count(String where, Object... args) {
        return jdbc.queryForObject("select count(*) from " + where, Integer.class, args);
    }
}
