package com.mylog.platform.security;

import com.mylog.identity.application.AdminMfaService;
import com.mylog.identity.application.IdentityService;
import com.mylog.identity.infrastructure.IdentityAuthenticationConverter;
import com.mylog.identity.infrastructure.IdentityJwt;
import com.mylog.platform.config.MylogProperties;
import com.mylog.platform.web.ApiProblemFactory;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.GlobalExceptionHandler;
import com.mylog.user.api.UserController;
import com.mylog.user.application.AccountDeletionService;
import com.mylog.user.application.DataResetService;
import com.mylog.user.application.UserProfileUseCase;
import com.mylog.user.application.query.ProfileView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Exercises the production security filter and HTTP mapping without a database or external services. */
@SpringJUnitWebConfig(ProfileAvatarHttpTest.Config.class)
@org.springframework.test.context.TestPropertySource(properties = "mylog.identity.enabled=true")
class ProfileAvatarHttpTest {
    @Configuration @EnableWebMvc @org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
    @Import({SecurityConfiguration.class, UserController.class, GlobalExceptionHandler.class,
            SecurityContextCurrentUserProvider.class, ProblemAuthenticationEntryPoint.class,
            ProblemAccessDeniedHandler.class, SecurityProblemWriter.class, ApiProblemFactory.class})
    static class Config {
        @Bean MylogProperties properties() {
            return new MylogProperties("all", new MylogProperties.Web(List.of("http://localhost:3000")),
                    new MylogProperties.OpenApi(false), new MylogProperties.Identity(true, null));
        }
        @Bean UserProfileUseCase profiles() { return mock(UserProfileUseCase.class); }
        @Bean IdentityService identity() { return mock(IdentityService.class); }
        @Bean DataResetService reset() { return mock(DataResetService.class); }
        @Bean AccountDeletionService accountDeletion() { return mock(AccountDeletionService.class); }
        @Bean AdminMfaService adminMfa() {
            AdminMfaService service = mock(AdminMfaService.class);
            when(service.access(any(), any())).thenReturn(new AdminMfaService.Access(AdminMfaService.State.NOT_APPLICABLE, null));
            return service;
        }
        @Bean IdentityJwt tokens() { return mock(IdentityJwt.class); }
        @Bean IdentityAuthenticationConverter converter() { return mock(IdentityAuthenticationConverter.class); }
        @Bean Clock clock() { return Clock.systemUTC(); }
        @Bean ObjectMapper mapper() { return new ObjectMapper(); }
    }

    @Autowired WebApplicationContext context;
    @Autowired UserProfileUseCase profiles;
    @Autowired IdentityService identity;
    MockMvc mvc;
    final UUID owner = UUID.randomUUID();
    final byte[] bytes = new byte[] {1, 2, 3};

    @BeforeEach void setup() {
        reset(profiles, identity);
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        when(identity.plan(any())).thenReturn(com.mylog.identity.application.AccountPlan.FREE_PLAN);
        when(profiles.updateAvatar(eq(owner), any(), any(), eq(3L))).thenReturn(view(owner, 4, "data:image/jpeg;base64,synthetic"));
    }

    @Test void uploadAndDeleteRequireAuthentication() throws Exception {
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file()).header("If-Match", "\"3\""))
                .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/v1/me/avatar").header("If-Match", "\"3\""))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(profiles, identity);
    }

    @Test void multipartUsesTheAuthenticatedOwnerAndForwardsVersionAndQuota() throws Exception {
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file())
                        .with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"3\""))
                .andExpect(status().isOk()).andExpect(header().string("ETag", "\"4\""))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.userId").value(owner.toString()))
                .andExpect(jsonPath("$.avatarUrl").value("data:image/jpeg;base64,synthetic"));
        verify(profiles).updateAvatar(owner, bytes, "image/png", 3);
        verify(identity).checkWriteQuota(owner, "profile-avatar", 10, 3600);
    }

    @Test void missingVersionIs400AndAConflictIs409() throws Exception {
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file())
                        .with(jwt().jwt(j -> j.subject(owner.toString()))))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(profiles, identity);
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar")
                        .with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"3\""))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(profiles, identity);
        when(profiles.updateAvatar(eq(owner), any(), any(), eq(1L))).thenThrow(new ConflictException("Version changed"));
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file())
                        .with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"1\""))
                .andExpect(status().isConflict());
    }

    @Test void quotaRejectionDoesNotUpdateTheImage() throws Exception {
        doThrow(new com.mylog.platform.web.RateLimitExceededException()).when(identity)
                .checkWriteQuota(owner, "profile-avatar", 10, 3600);
        mvc.perform(multipart(HttpMethod.PUT, "/api/v1/me/avatar").file(file())
                        .with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"3\""))
                .andExpect(status().isTooManyRequests());
        verifyNoInteractions(profiles);
    }

    @Test void deletionReturnsTheUpdatedProfileAndOtherUsersReadTheirOwnProfile() throws Exception {
        when(profiles.updateAvatar(owner, null, null, 4)).thenReturn(view(owner, 5, null));
        mvc.perform(delete("/api/v1/me/avatar").with(jwt().jwt(j -> j.subject(owner.toString()))).header("If-Match", "\"4\""))
                .andExpect(status().isOk()).andExpect(jsonPath("$.avatarUrl").doesNotExist())
                .andExpect(header().string("ETag", "\"5\""));
        UUID other = UUID.randomUUID();
        when(profiles.get(other)).thenReturn(view(other, 0, null));
        mvc.perform(get("/api/v1/me").with(jwt().jwt(j -> j.subject(other.toString()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.userId").value(other.toString()))
                .andExpect(jsonPath("$.avatarUrl").doesNotExist());
        verify(profiles).get(other);
    }

    private MockMultipartFile file() { return new MockMultipartFile("file", "synthetic.png", "image/png", bytes); }
    private static ProfileView view(UUID owner, long version, String avatar) {
        return new ProfileView(owner, "Synthetic", "Synthetic", List.of(), "UTC", "vi", null, version, "off", avatar, "paper");
    }
}
