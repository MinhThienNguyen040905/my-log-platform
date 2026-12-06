package com.mylog.user;

import com.mylog.TestcontainersConfiguration;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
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
        assertThat(avatar).startsWith("data:image/jpeg;base64,");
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
