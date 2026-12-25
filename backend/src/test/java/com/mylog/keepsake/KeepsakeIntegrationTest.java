package com.mylog.keepsake;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.keepsake.application.FutureLetterService;
import com.mylog.keepsake.application.SmallWinService;
import com.mylog.keepsake.application.query.LetterSummaryView;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.text.Normalizer;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Letters to one's future self (UC-18) and small wins (UC-19). Synthetic text only. */
@Import({TestcontainersConfiguration.class, KeepsakeIntegrationTest.FixedClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@ActiveProfiles("test") @AutoConfigureMockMvc @Testcontainers(disabledWithoutDocker = true)
class KeepsakeIntegrationTest {
    /** Already 5 October in Ho Chi Minh City, still 4 October in UTC. */
    private static final Instant NOW = Instant.parse("2026-10-04T18:00:00Z");
    private static final LocalDate TODAY = LocalDate.of(2026, 10, 5);
    private static final String LETTERS = "/api/v1/keepsakes/letters";
    private static final String WINS = "/api/v1/keepsakes/wins";

    @org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean @Primary Clock keepsakeClock() { return Clock.fixed(NOW, ZoneId.of("UTC")); }
    }

    @Autowired FutureLetterService letters;
    @Autowired SmallWinService wins;
    @Autowired JournalService journal;
    @Autowired ObjectMapper mapper;
    @Autowired UserProfileUseCase users;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @MockitoBean VerificationDelivery delivery;

    @Test void closedLettersNeverShowTheirTextAndOpenEarlyOnlyWhenConfirmed() throws Exception {
        UUID owner = user();
        mvc.perform(as(owner, post(LETTERS)).content("""
                        {"title":"Gửi mùa hè","body":"Dòng một\\nDòng hai","openOn":"2027-06-01"}"""))
                .andExpect(status().isCreated()).andExpect(header().string("ETag", "\"0\""))
                .andExpect(jsonPath("$.letter.state").value("SEALED")).andExpect(jsonPath("$.body").doesNotExist())
                .andExpect(jsonPath("$.showSupport").value(false));
        UUID id = only(owner).id();
        byte[] raw = jdbc.queryForObject("select encrypted_body from future_letters where id=?", byte[].class, id);
        assertFalse(new String(raw, StandardCharsets.UTF_8).contains("Dòng"));

        mvc.perform(as(owner, get(LETTERS))).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].title").value("Gửi mùa hè"))
                .andExpect(content().string(not(containsString("Dòng"))));
        mvc.perform(as(owner, post(LETTERS + "/{id}:open", id)).content("{}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.detail").value("LETTER_NOT_DUE"));
        assertNull(only(owner).openedAt());
        mvc.perform(as(owner, post(LETTERS + "/{id}:open", id)).content("{\"early\":true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.body").value("Dòng một\nDòng hai"))
                .andExpect(jsonPath("$.letter.state").value("OPENED"));
        // An open letter can be read again without confirming.
        assertEquals("Dòng một\nDòng hai", letters.open(owner, id, false).body());
    }

    @Test void othersGetNotFoundAndAnonymousIsRejected() throws Exception {
        UUID owner = user(), stranger = user();
        UUID id = letters.create(owner, null, "Riêng tư", null).letter().id();
        mvc.perform(get(LETTERS)).andExpect(status().isUnauthorized());
        assertTrue(letters.list(stranger).isEmpty());
        mvc.perform(as(stranger, post(LETTERS + "/{id}:open", id)).content("{\"early\":true}")).andExpect(status().isNotFound());
        mvc.perform(as(stranger, post(LETTERS + "/{id}:dismiss-card", id))).andExpect(status().isNotFound());
        mvc.perform(as(stranger, patch(LETTERS + "/{id}", id)).header("If-Match", "\"0\"").content("{\"title\":\"X\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(as(stranger, delete(LETTERS + "/{id}", id))).andExpect(status().isNotFound());
        assertNull(only(owner).openedAt());
        mvc.perform(as(owner, delete(LETTERS + "/{id}", id))).andExpect(status().isNoContent());
        assertTrue(letters.list(owner).isEmpty());
    }

    @Test void datesFollowTheProfileTimezoneAndLimitsHold() {
        UUID owner = user();
        assertThrows(InvalidRequestException.class, () -> letters.create(owner, null, "Hôm nay", TODAY));
        assertThrows(InvalidRequestException.class, () -> letters.create(owner, null, "Xa quá", TODAY.plusYears(10).plusDays(1)));
        assertThrows(InvalidRequestException.class, () -> letters.create(owner, null, "  \n ", null));
        assertThrows(InvalidRequestException.class, () -> letters.create(owner, null, "a".repeat(5001), null));
        assertThrows(InvalidRequestException.class, () -> letters.create(owner, "a".repeat(101), "Nội dung", null));
        assertEquals("SEALED", letters.create(owner, " ", "Ngày mai", TODAY.plusDays(1)).letter().state());
        assertNull(only(owner).title());
        letters.create(owner, null, "Đủ mười năm", TODAY.plusYears(10));
        assertEquals("READY", letters.create(owner, null, "Lúc nào cũng được", null).letter().state());
        for (int i = letters.list(owner).size(); i < 200; i++) letters.create(owner, null, "Thư " + i, null);
        assertEquals("LETTER_LIMIT_REACHED",
                assertThrows(ConflictException.class, () -> letters.create(owner, null, "Quá", null)).safeDetail());
    }

    @Test void dueCardShowsOnceCanBeDismissedAndSwitchedOff() throws Exception {
        UUID owner = user();
        UUID id = letters.create(owner, null, "Đến hẹn", TODAY.plusDays(1)).letter().id();
        assertFalse(only(owner).showDueCard(), "not due yet");
        jdbc.update("update future_letters set open_on=? where id=?", java.sql.Date.valueOf(TODAY), id);
        assertEquals("READY", only(owner).state());
        assertTrue(only(owner).showDueCard());

        mvc.perform(as(owner, get("/api/v1/keepsakes/preferences"))).andExpect(jsonPath("$.letterDueCard").value(true));
        mvc.perform(as(owner, put("/api/v1/keepsakes/preferences")).content("{}")).andExpect(status().isBadRequest());
        mvc.perform(as(owner, put("/api/v1/keepsakes/preferences")).content("{\"letterDueCard\":false}")).andExpect(status().isOk());
        assertFalse(only(owner).showDueCard());
        letters.setDueCardEnabled(owner, true);
        assertTrue(only(owner).showDueCard());

        mvc.perform(as(owner, post(LETTERS + "/{id}:dismiss-card", id))).andExpect(status().isNoContent());
        assertFalse(only(owner).showDueCard());
        assertEquals("READY", only(owner).state(), "the letter stays");

        UUID anytime = user();
        letters.create(anytime, null, "Không hẹn ngày", null);
        assertFalse(only(anytime).showDueCard(), "no date, no card");
    }

    @Test void textChangesOnlyAfterOpeningAndDateOnlyBefore() throws Exception {
        UUID owner = user();
        UUID id = letters.create(owner, "Cũ", "Bản đầu", TODAY.plusDays(3)).letter().id();
        assertEquals("LETTER_STILL_CLOSED", assertThrows(ConflictException.class,
                () -> letters.update(owner, id, null, "Sửa lén", null, false, 0)).safeDetail());
        assertThrows(InvalidRequestException.class, () -> letters.update(owner, id, null, null, TODAY, false, 0));
        mvc.perform(as(owner, patch(LETTERS + "/{id}", id)).header("If-Match", "\"0\"")
                        .content("{\"title\":\"Mới\",\"anytime\":true}"))
                .andExpect(status().isOk()).andExpect(header().string("ETag", "\"1\""))
                .andExpect(jsonPath("$.letter.title").value("Mới")).andExpect(jsonPath("$.letter.state").value("READY"))
                .andExpect(jsonPath("$.body").doesNotExist());
        assertThrows(ConflictException.class, () -> letters.update(owner, id, "Trễ", null, null, false, 0));

        letters.open(owner, id, false);
        assertEquals("Bản hai", letters.update(owner, id, null, "Bản hai", null, false, 1).body());
        assertThrows(InvalidRequestException.class, () -> letters.update(owner, id, null, null, TODAY.plusDays(9), false, 2));
        assertNull(letters.update(owner, id, "", null, null, false, 2).letter().title(), "a blank title removes it");
        assertEquals("Bản hai", letters.open(owner, id, false).body());
    }

    @Test void riskPhrasesStillSaveAndAskForSupportWithoutStoringTheResult() {
        UUID owner = user();
        var saved = letters.create(owner, null, "Thư giả định: mình không muốn sống nữa", TODAY.plusDays(1));
        assertTrue(saved.showSupport());
        assertNull(saved.body());
        assertTrue(letters.open(owner, saved.letter().id(), true).showSupport(), "asked again when read");
        String decomposed = Normalizer.normalize("Thư giả định: tự tử", Normalizer.Form.NFD);
        assertTrue(letters.create(owner, null, decomposed, null).showSupport());
        assertTrue(letters.create(owner, "Giả định: muốn chết", "Bình thường", null).showSupport(), "title counts too");
        assertEquals(0, jdbc.queryForObject("select count(*) from safety_events where user_id=?", Integer.class, owner));
        assertFalse(letters.create(owner, null, "Hôm nay mình học bơi", null).showSupport());
    }

    @Test void winsAreEncryptedOwnerScopedAndEditedByVersion() throws Exception {
        UUID owner = user(), stranger = user();
        mvc.perform(get(WINS)).andExpect(status().isUnauthorized());
        mvc.perform(as(owner, post(WINS)).content("{\"text\":\"Đi bộ mười phút\",\"occurredOn\":\"2026-10-05\"}"))
                .andExpect(status().isCreated()).andExpect(header().string("ETag", "\"0\""))
                .andExpect(jsonPath("$.text").value("Đi bộ mười phút")).andExpect(jsonPath("$.journalEntryId").doesNotExist());
        UUID id = wins.list(owner, null, 20).items().getFirst().id();
        byte[] raw = jdbc.queryForObject("select encrypted_text from small_wins where id=?", byte[].class, id);
        assertFalse(new String(raw, StandardCharsets.UTF_8).contains("Đi bộ"));

        assertTrue(wins.list(stranger, null, 20).items().isEmpty());
        mvc.perform(as(stranger, patch(WINS + "/{id}", id)).header("If-Match", "\"0\"").content("{\"text\":\"X\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(as(stranger, delete(WINS + "/{id}", id))).andExpect(status().isNotFound());

        mvc.perform(as(owner, patch(WINS + "/{id}", id)).header("If-Match", "\"0\"").content("{\"text\":\"Đi bộ hai mươi phút\"}"))
                .andExpect(status().isOk()).andExpect(header().string("ETag", "\"1\""))
                .andExpect(jsonPath("$.occurredOn").value("2026-10-05"));
        mvc.perform(as(owner, patch(WINS + "/{id}", id)).header("If-Match", "\"0\"").content("{\"text\":\"Trễ\"}"))
                .andExpect(status().isConflict());
        assertEquals("Đi bộ hai mươi phút", wins.list(owner, null, 20).items().getFirst().text());
        mvc.perform(as(owner, delete(WINS + "/{id}", id))).andExpect(status().isNoContent());
        assertTrue(wins.list(owner, null, 20).items().isEmpty());
    }

    @Test void winsLinkOnlyToOwnEntriesAndOutliveThem() throws Exception {
        UUID owner = user(), stranger = user();
        var entry = entry(owner);
        UUID foreign = entry(stranger).id();
        assertThrows(ResourceNotFoundException.class, () -> wins.create(owner, "Lén gắn", TODAY, foreign));
        var win = wins.create(owner, "Viết được một bài", TODAY, entry.id());
        assertEquals(entry.id(), win.journalEntryId());
        assertThrows(ResourceNotFoundException.class, () -> wins.update(owner, win.id(), null, null, foreign, false, 0));
        assertThrows(InvalidRequestException.class, () -> wins.update(owner, win.id(), null, null, entry.id(), true, 0));
        assertNull(wins.update(owner, win.id(), null, null, null, true, 0).journalEntryId());
        assertEquals(entry.id(), wins.update(owner, win.id(), null, null, entry.id(), false, 1).journalEntryId());

        journal.delete(owner, entry.id(), entry.version());
        var kept = wins.list(owner, null, 20).items().getFirst();
        assertEquals("Viết được một bài", kept.text());
        assertNull(kept.journalEntryId(), "a deleted entry is not linked any more");
        assertEquals("Vẫn sửa được", wins.update(owner, win.id(), "Vẫn sửa được", null, null, false, 2).text());
        jdbc.update("delete from journal_entries where id=?", entry.id());
        assertEquals(1, wins.list(owner, null, 20).items().size(), "purging the entry keeps the note");
    }

    @Test void winsPageNewestDayFirstAndLimitsHold() {
        UUID owner = user();
        assertThrows(InvalidRequestException.class, () -> wins.create(owner, "Ngày mai", TODAY.plusDays(1), null));
        assertThrows(InvalidRequestException.class, () -> wins.create(owner, " \n ", TODAY, null));
        assertThrows(InvalidRequestException.class, () -> wins.create(owner, "a".repeat(501), TODAY, null));
        wins.create(owner, "Hôm kia", TODAY.minusDays(2), null);
        wins.create(owner, "Hôm nay, trước", TODAY, null);
        wins.create(owner, "Hôm nay, sau", TODAY, null);
        wins.create(owner, "Hôm qua", TODAY.minusDays(1), null);
        var first = wins.list(owner, null, 1);
        assertEquals(List.of("Hôm nay, sau"), first.items().stream().map(w -> w.text()).toList());
        var rest = wins.list(owner, first.nextCursor(), 3);
        assertEquals(List.of("Hôm nay, trước", "Hôm qua", "Hôm kia"), rest.items().stream().map(w -> w.text()).toList());
        assertNull(rest.nextCursor());
        assertThrows(InvalidRequestException.class, () -> wins.list(owner, "hong", 20));
        assertThrows(InvalidRequestException.class, () -> wins.list(owner, null, 51));
        jdbc.update("""
                insert into small_wins(id,user_id,encrypted_text,text_iv,text_wrapped_key,text_key_version,occurred_on,created_at,updated_at)
                select gen_random_uuid(),user_id,encrypted_text,text_iv,text_wrapped_key,text_key_version,occurred_on,created_at,updated_at
                from small_wins cross join generate_series(1,249) where user_id=?
                """, owner);
        assertEquals("WIN_LIMIT_REACHED",
                assertThrows(ConflictException.class, () -> wins.create(owner, "Quá", TODAY, null)).safeDetail());
    }

    private com.mylog.journal.application.query.JournalEntryView entry(UUID user) throws Exception {
        return journal.create(user, new CreateJournalEntryCommand("Bài giả định",
                mapper.readTree("{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Một ngày\"}]}]}"),
                null, NOW, "Asia/Ho_Chi_Minh", null, null, null, null, null), "win-entry-" + UUID.randomUUID());
    }

    private LetterSummaryView only(UUID user) {
        var all = letters.list(user);
        assertEquals(1, all.size());
        return all.getFirst();
    }

    private static MockHttpServletRequestBuilder as(UUID user, MockHttpServletRequestBuilder request) {
        return request.with(jwt().jwt(j -> j.subject(user.toString()))).contentType("application/json");
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "keepsake-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',?,?)
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), Timestamp.from(NOW), Timestamp.from(NOW));
        users.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", NOW);
        return id;
    }
}
