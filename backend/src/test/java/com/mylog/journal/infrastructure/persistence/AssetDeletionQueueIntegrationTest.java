package com.mylog.journal.infrastructure.persistence;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.journal.application.AssetDeletionQueue;
import com.mylog.journal.application.AssetDeletionWorker;
import com.mylog.journal.infrastructure.LocalFileAssetStorage;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.AccountDeletionService;
import com.mylog.user.application.DataResetService;
import com.mylog.user.application.UserProfileUseCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doThrow;

/** Image files leave storage whichever way their rows are deleted, even when storage fails at first. */
@Import({TestcontainersConfiguration.class, AssetDeletionQueueIntegrationTest.FixedClock.class})
@SpringBootTest(properties = {"mylog.identity.enabled=true", "mylog.deletion.enabled=true", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN",
        // The tests run the workers themselves.
        "mylog.assets.deletion-delay-ms=3600000", "mylog.deletion.poll-delay-ms=3600000"})
@ActiveProfiles("test") @Testcontainers(disabledWithoutDocker = true)
class AssetDeletionQueueIntegrationTest {
    private static final Instant NOW = Instant.parse("2026-10-10T00:00:00Z");
    private static final String PASSWORD = "CorrectHorseBattery7!";
    @TempDir static Path files;

    @TestConfiguration(proxyBeanMethods = false)
    static class FixedClock {
        @Bean @Primary Clock assetClock() { return Clock.fixed(NOW, ZoneOffset.UTC); }
    }
    @DynamicPropertySource static void storage(DynamicPropertyRegistry registry) {
        registry.add("mylog.assets.local-dir", files::toString);
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @Autowired DataResetService reset;
    @Autowired AccountDeletionService deletion;
    @Autowired AssetDeletionQueue queue;
    @Autowired AssetDeletionWorker worker;
    @Autowired JournalCleanup entries;
    @Autowired OrphanJournalAssetCleanupJob images;
    @Autowired TransactionTemplate transactions;
    @MockitoSpyBean LocalFileAssetStorage storage;
    @MockitoBean VerificationDelivery delivery;

    @BeforeEach void emptyQueue() { jdbc.update("delete from asset_deletion_queue"); }

    @Test void startingOverKeepsTrackOfFilesWhileStorageIsDown() {
        UUID owner = user(), other = user();
        Path attached = image(owner, entry(owner, null), "READY", null), draft = image(owner, null, "PENDING_ATTACH", null);
        Path untouched = image(other, entry(other, null), "READY", null);
        reset.reset(owner, UUID.randomUUID(), PASSWORD);
        assertEquals(0, count("journal_assets where user_id='" + owner + "'"));
        assertEquals(2, count("asset_deletion_queue"));

        doThrow(new IllegalStateException("synthetic outage")).when(storage).delete(any(), any(), any());
        worker.poll();
        assertTrue(Files.exists(attached) && Files.exists(draft));
        assertEquals(2, count("asset_deletion_queue where attempt=1 and lease_expires_at is null and last_error_code='STORAGE_FAILED'"
                + " and available_at='2026-10-10T00:01:00Z'"));
        doCallRealMethod().when(storage).delete(any(), any(), any());
        worker.poll();
        assertTrue(Files.exists(attached), "waits before trying again");

        jdbc.update("update asset_deletion_queue set available_at=?", Timestamp.from(NOW));
        worker.poll();
        assertFalse(Files.exists(attached) || Files.exists(draft));
        assertTrue(Files.exists(untouched));
        assertEquals(0, count("asset_deletion_queue"));
    }

    @Test void deletingAnAccountDoesNotWaitForStorageAndTakesRemovedImagesToo() {
        UUID owner = user();
        Path attached = image(owner, entry(owner, null), "READY", null);
        Path removed = image(owner, entry(owner, null), "DELETED", NOW.minus(Duration.ofDays(1)));
        var request = deletion.request(owner, null, PASSWORD);
        jdbc.update("update deletion_requests set scheduled_for=? where id=?", Timestamp.from(NOW.minusSeconds(1)), request.id());
        deletion.poll();
        assertEquals(0, count("users where id='" + owner + "'"));
        assertEquals(2, count("asset_deletion_queue"), "outlives the account");
        worker.poll();
        assertFalse(Files.exists(attached) || Files.exists(removed));
    }

    @Test void routineCleanupDeletesFilesOfOldEntriesRemovedImagesAndDrafts() {
        UUID owner = user();
        Instant old = NOW.minus(Duration.ofDays(31)), recent = NOW.minus(Duration.ofDays(29));
        Path oldEntry = image(owner, entry(owner, old), "DELETED", recent);
        Path oldImage = image(owner, entry(owner, null), "DELETED", old);
        Path oldDraft = image(owner, null, "PENDING_ATTACH", null);
        jdbc.update("update journal_assets set created_at=? where status='PENDING_ATTACH' and user_id=?",
                Timestamp.from(NOW.minus(Duration.ofHours(73))), owner);
        Path kept = image(owner, entry(owner, null), "READY", null);
        Path recentlyRemoved = image(owner, entry(owner, null), "DELETED", recent);
        entries.purge();
        images.cleanup();
        worker.poll();
        assertFalse(Files.exists(oldEntry), "entry deleted 31 days ago");
        assertFalse(Files.exists(oldImage), "image removed 31 days ago");
        assertFalse(Files.exists(oldDraft), "never attached");
        assertTrue(Files.exists(kept) && Files.exists(recentlyRemoved));
        assertEquals(0, count("asset_deletion_queue"));
    }

    @Test void aLateWorkerCannotTouchAClaimItLost() {
        UUID owner = user();
        image(owner, null, "PENDING_ATTACH", null);
        transactions.executeWithoutResult(s -> queue.addAllOf(owner, NOW));
        transactions.executeWithoutResult(s -> queue.addAllOf(owner, NOW)); // twice leaves one row
        var first = transactions.execute(s -> queue.claim(NOW)).orElseThrow();
        assertTrue(transactions.execute(s -> queue.claim(NOW.plusSeconds(299))).isEmpty(), "still held");
        var second = transactions.execute(s -> queue.claim(NOW.plusSeconds(301))).orElseThrow();
        transactions.executeWithoutResult(s -> queue.done(first));
        assertEquals(1, count("asset_deletion_queue"));
        transactions.executeWithoutResult(s -> queue.done(second));
        assertEquals(0, count("asset_deletion_queue"));
    }

    private Path image(UUID owner, UUID entry, String status, Instant deletedAt) {
        UUID id = UUID.randomUUID();
        var stored = storage.store(owner, id, new byte[] {1, 2, 3}, "png", "image/png");
        jdbc.update("""
                insert into journal_assets(id,journal_entry_id,user_id,provider_asset_id,public_id,provider_version,format,
                    delivery_type,asset_type,mime_type,size_bytes,sha256,status,created_at,deleted_at)
                values (?,?,?,?,?,1,'png','AUTHENTICATED','IMAGE','image/png',3,?,?,?,?)
                """, id, entry, owner, stored.providerAssetId(), stored.publicId(), new byte[32], status, Timestamp.from(NOW),
                deletedAt == null ? null : Timestamp.from(deletedAt));
        return storage.resolveLocalFile(owner, id, "png");
    }

    private UUID entry(UUID owner, Instant deletedAt) {
        UUID id = UUID.randomUUID();
        var payload = cipher.encrypt("journal_entries.payload", owner, id, "{}");
        jdbc.update("""
                insert into journal_entries(id,user_id,encrypted_payload,payload_iv,wrapped_data_key,encryption_key_version,
                    content_format_version,occurred_at,local_date,timezone,entry_status,risk_level,analysis_status,created_at,updated_at,deleted_at)
                values (?,?,?,?,?,?,1,?,'2026-08-01','UTC','SAVED','UNKNOWN','PENDING',?,?,?)
                """, id, owner, payload.ciphertext(), payload.iv(), payload.wrappedKey(), payload.keyVersion(), Timestamp.from(NOW),
                Timestamp.from(NOW), Timestamp.from(NOW), deletedAt == null ? null : Timestamp.from(deletedAt));
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        String email = "asset-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                values (?,?,?,?,?,?,?,'LOCAL','ACTIVE',?,?)
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(),
                encrypted.keyVersion(), new BCryptPasswordEncoder(4).encode(PASSWORD), Timestamp.from(NOW), Timestamp.from(NOW));
        profiles.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", NOW);
        return id;
    }

    private int count(String from) { return jdbc.queryForObject("select count(*) from " + from, Integer.class); }
}
