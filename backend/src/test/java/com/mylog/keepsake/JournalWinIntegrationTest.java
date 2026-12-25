package com.mylog.keepsake;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.SmallWinReader;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.keepsake.application.AchievementService;
import com.mylog.keepsake.application.JournalWinService;
import com.mylog.keepsake.application.JournalWinService.Outcome;
import com.mylog.keepsake.application.SmallWinService;
import com.mylog.keepsake.application.query.WinView;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.AccountDataReset;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

/** Small progress found in the journal (UC-19 stage 2) with the keyword reader. Synthetic text only. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.small-wins.reader.provider=fake", "spring.mail.host=localhost",
        "mylog.small-wins.poll-delay-ms=3600000", "mylog.small-wins.purge-delay-ms=3600000",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class JournalWinIntegrationTest {
    private static final String WIN = "Mình đã đi bộ mười phút.";
    private static final String TEXT = "Trời âm u. " + WIN + " Tối ăn cơm.";

    @Autowired JournalWinService reading;
    @Autowired SmallWinService wins;
    @Autowired AchievementService achievements;
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired AccountDataReset reset;
    @Autowired TransactionTemplate tx;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @Autowired MockMvc mvc;
    @MockitoBean VerificationDelivery delivery;
    @MockitoSpyBean SmallWinReader reader;

    @BeforeEach void onlyThisTestsUsers() { jdbc.update("update users set status='SUSPENDED' where status='ACTIVE'"); }

    @Test void readsOnlyWithBothConsentsAndOnlyScreenedRecentEntries() throws Exception {
        UUID user = user();
        UUID good = entry(user, TEXT, "NORMAL", 1);
        entry(user, TEXT, "HIGH", 1);
        entry(user, TEXT, "UNKNOWN", 1);
        entry(user, TEXT, "NORMAL", 45);
        assertEquals(Outcome.IDLE, reading.readNext());
        users.decideConsent(user, "SMALL_WINS", "sw-v1", true);
        assertEquals(Outcome.IDLE, reading.readNext(), "analysis consent is needed too");
        verifyNoInteractions(reader);

        users.decideConsent(user, "AI_PROCESSING", "v1", true);
        assertEquals(1, readAll());
        WinView win = shown(user).getFirst();
        assertEquals(List.of(WIN, "JOURNAL", good), List.of(win.text(), win.source(), win.journalEntryId()));
        assertEquals(1, shown(user).size());
        assertEquals(1, count("ai_usage_records where user_id=? and operation='SMALL_WIN_READING'", user));
        assertEquals(0, count("small_wins where user_id=? and position('đi bộ'::bytea in encrypted_text)>0", user), "encrypted");
        assertEquals(0, wins.list(user(), null, 20).items().size(), "nobody else sees it");
        mvc.perform(get("/api/v1/keepsakes/wins").with(jwt().jwt(j -> j.subject(user.toString()))))
                .andExpect(jsonPath("$.items[0].source").value("JOURNAL"));
        mvc.perform(get("/api/v1/keepsakes/preferences").with(jwt().jwt(j -> j.subject(user.toString()))))
                .andExpect(jsonPath("$.journalWinsAvailable").value(true));
    }

    @Test void inventedSentencesAreNeverShown() throws Exception {
        UUID user = consenting();
        entry(user, TEXT, "NORMAL", 1);
        doReturn(found("Bạn là người chiến thắng.")).when(reader).read(any(), any());
        assertEquals(Outcome.READ, reading.readNext());
        assertTrue(shown(user).isEmpty());
        assertEquals(Outcome.IDLE, reading.readNext(), "read once");
    }

    @Test void anEditedEntryHidesTheOldSentenceAtOnceAndIsReadAgain() throws Exception {
        UUID user = consenting();
        UUID entry = entry(user, TEXT, "NORMAL", 1);
        readAll();
        jdbc.update("update journal_entries set content_version=content_version+1 where id=?", entry);
        assertTrue(shown(user).isEmpty());
        assertEquals(1, readAll());
        assertEquals(1, shown(user).size());
        jdbc.update("update journal_entries set risk_level='HIGH' where id=?", entry);
        assertTrue(shown(user).isEmpty());
        jdbc.update("update journal_entries set risk_level='NORMAL', deleted_at=now() where id=?", entry);
        assertTrue(shown(user).isEmpty());
        reading.purge();
        assertEquals(0, count("small_wins where user_id=?", user));
    }

    @Test void deletingItMeansItNeverComesBack() throws Exception {
        UUID user = consenting();
        UUID entry = entry(user, TEXT, "NORMAL", 1);
        readAll();
        wins.delete(user, shown(user).getFirst().id());
        jdbc.update("update journal_entries set content_version=content_version+1 where id=?", entry);
        assertEquals(0, readAll());
        assertTrue(shown(user).isEmpty());
    }

    @Test void anEditedSentenceBecomesTheUsersOwnNote() throws Exception {
        UUID user = consenting();
        UUID entry = entry(user, TEXT, "NORMAL", 1);
        readAll();
        WinView found = shown(user).getFirst();
        assertEquals(0, achievements.refresh(user).summary().wins(), "found sentences do not count towards achievements");
        WinView mine = wins.update(user, found.id(), "Mình đi bộ được rồi.", null, null, false, found.version());
        assertEquals("USER", mine.source());
        jdbc.update("update journal_entries set content_version=content_version+1 where id=?", entry);
        assertEquals(0, readAll());
        users.decideConsent(user, "SMALL_WINS", "sw-v1", false);
        reading.purge();
        assertEquals(List.of("Mình đi bộ được rồi."), shown(user).stream().map(WinView::text).toList());
        assertEquals(1, achievements.refresh(user).summary().wins());
    }

    @Test void switchingOffRemovesFoundSentencesAndSwitchingOnReadsAgain() throws Exception {
        UUID user = consenting();
        entry(user, TEXT, "NORMAL", 1);
        readAll();
        users.decideConsent(user, "SMALL_WINS", "sw-v1", false);
        assertTrue(shown(user).isEmpty(), "gone at once");
        assertTrue(wins.exportAll(user).isEmpty());
        reading.purge();
        assertEquals(0, count("small_wins where user_id=?", user));
        assertEquals(0, count("small_win_readings where user_id=?", user));
        users.decideConsent(user, "SMALL_WINS", "sw-v1", true);
        assertEquals(1, readAll());
        tx.executeWithoutResult(s -> reset.reset(user, Instant.now()));
        assertEquals(0, count("small_wins where user_id=?", user) + count("small_win_readings where user_id=?", user));
    }

    @Test void consentWithdrawnDuringTheCallKeepsNothing() throws Exception {
        UUID user = consenting();
        entry(user, TEXT, "NORMAL", 1);
        doAnswer(call -> {
            users.decideConsent(user, "SMALL_WINS", "sw-v1", false);
            return found(WIN);
        }).when(reader).read(any(), any());
        assertEquals(Outcome.SKIPPED, reading.readNext());
        assertEquals(0, count("small_wins where user_id=?", user));
    }

    @Test void providerFailuresWaitAndGiveUpAfterFiveTries() throws Exception {
        UUID user = consenting();
        entry(user, TEXT, "NORMAL", 1);
        doReturn(new SmallWinReader.Result(false, List.of(), "fake", "m", 0, 0, BigDecimal.ZERO)).when(reader).read(any(), any());
        for (int attempt = 1; attempt <= 5; attempt++) {
            assertEquals(Outcome.FAILED, reading.readNext());
            assertEquals(Outcome.IDLE, reading.readNext(), "waits before trying again");
            jdbc.update("update small_win_readings set next_attempt_at=now() - interval '1 second' where user_id=?", user);
        }
        assertEquals(Outcome.IDLE, reading.readNext());
        verify(reader, times(5)).read(any(), contains("đi bộ"));
    }

    @Test void parallelWorkersReadAnEntryOnce() throws Exception {
        UUID user = consenting();
        entry(user, TEXT, "NORMAL", 1);
        try (var pool = Executors.newFixedThreadPool(4)) {
            Callable<Outcome> task = reading::readNext;
            long read = 0;
            for (var result : pool.invokeAll(List.of(task, task, task, task))) if (result.get() == Outcome.READ) read++;
            assertEquals(1, read);
        }
        assertEquals(1, shown(user).size());
        verify(reader, times(1)).read(any(), any());
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private static SmallWinReader.Result found(String quote) {
        return new SmallWinReader.Result(true, List.of(quote), "fake", "m", 0, 0, BigDecimal.ZERO);
    }

    private int readAll() {
        int read = 0;
        while (true) {
            Outcome outcome = reading.readNext();
            if (outcome == Outcome.IDLE) return read;
            assertEquals(Outcome.READ, outcome);
            read++;
        }
    }

    private List<WinView> shown(UUID user) { return wins.list(user, null, 20).items(); }

    private UUID consenting() {
        UUID user = user();
        users.decideConsent(user, "AI_PROCESSING", "v1", true);
        users.decideConsent(user, "SMALL_WINS", "sw-v1", true);
        return user;
    }

    private UUID entry(UUID user, String text, String risk, int daysAgo) throws Exception {
        var content = mapper.readTree(mapper.writeValueAsString(Map.of("type", "doc", "content", List.of(
                Map.of("type", "paragraph", "content", List.of(Map.of("type", "text", "text", text)))))));
        UUID id = journal.create(user, new CreateJournalEntryCommand("Nhật ký thử", content, null,
                Instant.now().minus(daysAgo, ChronoUnit.DAYS), "Asia/Ho_Chi_Minh", null, null, null, null, null),
                "win-" + UUID.randomUUID()).id();
        jdbc.update("update journal_entries set risk_level=? where id=?", risk, id);
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "win-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',now(),now())
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(), encrypted.keyVersion());
        users.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", Instant.now().minusSeconds(60));
        return id;
    }

    private int count(String where, Object... args) { return jdbc.queryForObject("select count(*) from " + where, Integer.class, args); }
}
