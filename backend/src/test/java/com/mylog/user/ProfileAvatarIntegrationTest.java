package com.mylog.user;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"spring.config.import=", "mylog.identity.enabled=true", "mylog.jobs.enabled=false",
        "mylog.cloudinary.enabled=false", "MYLOG_MAIL_FROM=noreply@example.test", "logging.level.root=WARN"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class ProfileAvatarIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired SensitiveDataCipher cipher;
    @Autowired UserProfileUseCase profiles;
    @Autowired ObjectMapper mapper;
    @MockitoBean VerificationDelivery delivery;
    @MockitoBean ProfileAvatarStorage storage;
    @Autowired ProfileAvatarAssetStore assets;
    @Autowired org.springframework.transaction.support.TransactionTemplate transactions;
    @org.junit.jupiter.api.BeforeEach void storage() {
        when(storage.publicId(any())).thenAnswer(c -> "test/avatars/"+c.getArgument(0));
        when(storage.signedUrl(any())).thenAnswer(c -> "https://images.example.test/"+c.getArgument(0)+".jpg");
    }

    @Test void avatarIsAuthenticatedOwnerScopedVersionedAndEncrypted() throws Exception {
        UUID owner = createUser();
        UUID other = createUser();
        var file = new MockMultipartFile("file", "synthetic.png", "image/png", AvatarImageProcessorTest.syntheticPng());
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file).header("If-Match", "\"0\""))
                .andExpect(status().isUnauthorized());
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file).with(jwt().jwt(j -> j.subject(owner.toString()))))
                .andExpect(status().isBadRequest());
        var response = mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file)
                        .with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"0\""))
                .andExpect(status().isOk()).andExpect(header().string("ETag", "\"1\""))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.avatarUrl").isNotEmpty()).andReturn().getResponse();
        String avatar = mapper.readTree(response.getContentAsString()).get("avatarUrl").asText();
        assertThat(avatar).startsWith("https://images.example.test/");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM profile_avatar_assets WHERE user_id=? AND state='ACTIVE'",Integer.class,owner)).isEqualTo(1);
        assertThat(profiles.get(other).avatarUrl()).isNull();
        byte[] ciphertext = jdbc.queryForObject("SELECT encrypted_profile FROM user_profiles WHERE user_id=?", byte[].class, owner);
        assertThat(new String(ciphertext, java.nio.charset.StandardCharsets.UTF_8)).doesNotContain(avatar, "data:image");
        mvc.perform(delete("/api/v1/me/avatar").with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"0\""))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/v1/me").with(jwt().jwt(j -> j.subject(owner.toString()))))
                .andExpect(jsonPath("$.avatarUrl").value(avatar));
        mvc.perform(delete("/api/v1/me/avatar").with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"1\""))
                .andExpect(status().isOk()).andExpect(header().string("ETag", "\"2\""))
                .andExpect(jsonPath("$.avatarUrl").doesNotExist());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM profile_avatar_assets WHERE user_id=? AND state='DELETE_PENDING'",Integer.class,owner)).isEqualTo(1);
    }

    @Test void rejectsSpoofedImagesWithoutTouchingOtherFieldsAndEnforcesQuota() throws Exception {
        UUID owner = createUser();
        var invalid = new MockMultipartFile("file", "fake.png", "image/png", new byte[] {1, 2, 3});
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(invalid)
                        .with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"0\""))
                .andExpect(status().isBadRequest());
        assertThat(profiles.get(owner).version()).isZero();
        for (int attempt = 0; attempt < 9; attempt++) {
            mvc.perform(delete("/api/v1/me/avatar").with(jwt().jwt(j -> j.subject(owner.toString())))
                            .header("If-Match", "\"" + attempt + "\""))
                    .andExpect(status().isOk());
        }
        mvc.perform(delete("/api/v1/me/avatar").with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"9\""))
                .andExpect(status().isTooManyRequests());
    }

    @Test void stagedUploadIsCommittedBeforeProviderCallAndConflictKeepsTheOldProfile() throws Exception {
        UUID owner=createUser();
        doAnswer(call -> {
            assertThat(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM profile_avatar_assets WHERE user_id=? AND state='UPLOADING'",
                    Integer.class,owner)).isEqualTo(1);
            profiles.update(owner,"Concurrent edit",null,null,null,null,null,null,0);
            return null;
        }).when(storage).upload(anyString(),any(byte[].class));
        assertThatThrownBy(() -> profiles.updateAvatar(owner,AvatarImageProcessorTest.syntheticPng(),"image/png",0))
                .isInstanceOf(com.mylog.platform.web.ConflictException.class);
        assertThat(profiles.get(owner).displayName()).isEqualTo("Concurrent edit");
        assertThat(profiles.get(owner).avatarUrl()).isNull();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM profile_avatar_assets WHERE user_id=? AND state='DELETE_PENDING'",
                Integer.class,owner)).isEqualTo(1);
    }

    @Test void leaseRecoveryFencesOldCompletionsAndOrphansRemainAvailableForCleanup() {
        // claim() takes work of any user, as the real worker does; start from an empty queue so assets left by
        // other tests in this shared database are not claimed here.
        jdbc.update("DELETE FROM profile_avatar_assets");
        UUID owner=createUser(), id=UUID.randomUUID(); Instant now=Instant.now();
        transactions.executeWithoutResult(s -> assets.stage(id,owner,"test/"+id,now,now.minusSeconds(1)));
        var first=transactions.execute(s -> assets.claim(now).orElseThrow());
        assertThat(first.id()).isEqualTo(id);
        var unclaimed=transactions.execute(s -> assets.claim(now));
        assertThat(unclaimed).isEmpty();
        var recovered=transactions.execute(s -> assets.claim(now.plusSeconds(301)).orElseThrow());
        assertThat(recovered.attempts()).isEqualTo(first.attempts()+1);
        transactions.executeWithoutResult(s -> assets.complete(id,first.attempts()));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM profile_avatar_assets WHERE id=?",Integer.class,id)).isEqualTo(1);
        transactions.executeWithoutResult(s -> assets.retry(id,recovered.attempts(),now));
        jdbc.update("DELETE FROM users WHERE id=?",owner);
        assertThat(jdbc.queryForObject("SELECT user_id FROM profile_avatar_assets WHERE id=?",UUID.class,id)).isNull();
        var orphan=transactions.execute(s -> assets.claim(now).orElseThrow());
        transactions.executeWithoutResult(s -> assets.complete(id,orphan.attempts()));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM profile_avatar_assets WHERE id=?",Integer.class,id)).isZero();
        assertThat(jdbc.queryForObject("SELECT relrowsecurity FROM pg_class WHERE oid='profile_avatar_assets'::regclass",Boolean.class)).isTrue();
    }

    private UUID createUser() {
        UUID id = UUID.randomUUID();
        String email = "avatar-" + id + "@example.test";
        var encrypted = cipher.encrypt("users.email", id, id, email);
        jdbc.update("""
                INSERT INTO users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,
                    password_hash,auth_provider,status,created_at,updated_at)
                VALUES(?,?,?,?,?,?,'synthetic-password-hash','LOCAL','ACTIVE',now(),now())
                """, id, cipher.lookupHash(email), encrypted.ciphertext(), encrypted.iv(), encrypted.wrappedKey(), encrypted.keyVersion());
        profiles.createDefault(id, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", Instant.now());
        return id;
    }
}
