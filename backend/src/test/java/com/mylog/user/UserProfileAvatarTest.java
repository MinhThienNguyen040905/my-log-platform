package com.mylog.user;

import com.mylog.platform.crypto.TestCiphers;
import com.mylog.platform.image.ImageInspectionService;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.user.application.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class UserProfileAvatarTest {
    final UserStore store = mock(UserStore.class);
    final ProfileAvatarAssetStore assets = mock(ProfileAvatarAssetStore.class);
    final ProfileAvatarStorage storage = mock(ProfileAvatarStorage.class);
    final org.springframework.transaction.PlatformTransactionManager manager = mock(org.springframework.transaction.PlatformTransactionManager.class);
    final org.springframework.transaction.support.TransactionTemplate tx = new org.springframework.transaction.support.TransactionTemplate(manager);
    final Map<UUID, UserStore.Profile> rows = new HashMap<>();
    final com.mylog.platform.crypto.SensitiveDataCipher cipher = TestCiphers.create();
    final UserProfileService profiles = new UserProfileService(store, cipher, UUID::randomUUID,
            Clock.fixed(Instant.parse("2026-12-06T00:00:00Z"), ZoneOffset.UTC), new ObjectMapper(),
            new AvatarImageProcessor(new ImageInspectionService()), assets, storage, tx);
    final UUID owner = UUID.randomUUID();

    @BeforeEach void setUp() {
        when(storage.publicId(any())).thenAnswer(c -> "test/avatars/"+c.getArgument(0));
        when(storage.signedUrl(any())).thenAnswer(c -> "https://images.example.test/"+c.getArgument(0)+".jpg");
        when(assets.activate(any(),any(),any())).thenReturn(true);
        when(assets.findOwnedActive(any(),any())).thenAnswer(c -> Optional.of(new ProfileAvatarAssetStore.Asset(
                c.getArgument(1),c.getArgument(0),"test/avatars/"+c.getArgument(1),"ACTIVE",0,Instant.now())));
        when(store.find(any())).thenAnswer(call -> Optional.ofNullable(rows.get(call.getArgument(0))));
        doAnswer(call -> { UserStore.Profile row = call.getArgument(0); rows.put(row.userId(), row); return null; })
                .when(store).create(any(), any());
        when(store.update(any(), anyLong(), any())).thenAnswer(call -> {
            UserStore.Profile next = call.getArgument(0);
            if (rows.get(next.userId()).version() != (long) call.getArgument(1)) return false;
            rows.put(next.userId(), next); return true;
        });
        profiles.createDefault(owner, "Asia/Ho_Chi_Minh", "vi", "v1", "v1", Instant.now());
    }

    @Test void persistsEncryptedAndPreservesAvatarAcrossOtherProfileEditsThenRemovesIt() throws Exception {
        assertThat(profiles.get(owner).avatarUrl()).isNull();
        var uploaded = profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 0);
        assertThat(uploaded.version()).isEqualTo(1);
        assertThat(profiles.get(owner).avatarUrl()).isEqualTo(uploaded.avatarUrl());
        assertThat(new String(rows.get(owner).payload().ciphertext(), java.nio.charset.StandardCharsets.UTF_8))
                .doesNotContain("data:image", "base64", uploaded.avatarUrl());
        assertThatThrownBy(() -> cipher.decrypt("user_profiles.profile", UUID.randomUUID(), owner, rows.get(owner).payload()))
                .isInstanceOf(IllegalStateException.class);
        var edited = profiles.update(owner, "Synthetic name", null, List.of("REFLECTION"), null, null, "cat", "moss", 1);
        assertThat(edited.avatarUrl()).isEqualTo(uploaded.avatarUrl());
        var removed = profiles.updateAvatar(owner, null, null, 2);
        assertThat(removed.avatarUrl()).isNull();
        assertThat(removed.displayName()).isEqualTo("Synthetic name");
        assertThat(removed.mascot()).isEqualTo("cat");
        assertThat(removed.theme()).isEqualTo("moss");
        assertThat(removed.version()).isEqualTo(3);
    }

    @Test void rejectsStaleUpdatesBadImagesAndOtherOwnersWithoutChangingTheProfile() throws Exception {
        var saved = profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 0);
        assertThatThrownBy(() -> profiles.updateAvatar(owner, null, null, 0)).isInstanceOf(ConflictException.class);
        assertThatThrownBy(() -> profiles.updateAvatar(owner, new byte[] {1, 2}, "image/png", 1))
                .isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> profiles.updateAvatar(UUID.randomUUID(), null, null, 0))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(profiles.get(owner)).isEqualTo(saved);
    }

    @Test void readsLegacyProfilesAndRejectsAConcurrentWrite() throws Exception {
        var previous = rows.get(owner);
        var legacy = cipher.encrypt("user_profiles.profile", owner, owner,
                "{\"displayName\":\"Legacy\",\"penName\":\"\",\"onboardingGoals\":[],\"mascot\":\"cat\"}");
        rows.put(owner, new UserStore.Profile(owner, legacy, previous.timezone(), previous.locale(), null, 0));
        assertThat(profiles.get(owner).avatarUrl()).isNull();
        assertThat(profiles.get(owner).theme()).isEqualTo("paper");
        assertThatThrownBy(() -> profiles.update(owner, null, null, null, null, null, null, "neon", 0))
                .isInstanceOf(InvalidRequestException.class);
        doReturn(false).when(store).update(any(), anyLong(), any());
        assertThatThrownBy(() -> profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 0))
                .isInstanceOf(ConflictException.class);
        assertThat(profiles.get(owner).displayName()).isEqualTo("Legacy");
        assertThat(profiles.get(owner).avatarUrl()).isNull();
    }
    @Test void failedUploadPreservesOldAvatarAndQueuesUncertainUploadForDelayedCleanup() throws Exception {
        var saved=profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 0);
        doThrow(new com.mylog.platform.web.DependencyUnavailableException()).when(storage).upload(any(),any());
        assertThatThrownBy(() -> profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 1))
                .isInstanceOf(com.mylog.platform.web.DependencyUnavailableException.class);
        assertThat(profiles.get(owner)).isEqualTo(saved);
        verify(assets).queueDelete(eq(owner),any(),eq(Instant.parse("2026-12-06T01:00:00Z")));
    }

    @Test void replacementQueuesPreviousAssetAndPayloadContainsOnlyTheReference() throws Exception {
        profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 0);
        String payload=cipher.decrypt("user_profiles.profile",owner,owner,rows.get(owner).payload());
        UUID previous=UUID.fromString(new ObjectMapper().readTree(payload).get("avatarAssetId").asText());
        assertThat(payload).doesNotContain("base64", "https://", "test/avatars");
        profiles.updateAvatar(owner, AvatarImageProcessorTest.syntheticPng(), "image/png", 1);
        verify(assets).queueDelete(owner,previous,Instant.parse("2026-12-06T00:00:00Z"));
    }

    @Test void legacyImageIsReadableAndOnlyWorkerMigrationMovesItToCloudinary() throws Exception {
        String data="data:image/jpeg;base64,"+java.util.Base64.getEncoder().encodeToString(
                new AvatarImageProcessor(new ImageInspectionService()).process(AvatarImageProcessorTest.syntheticPng(),"image/png"));
        var prior=rows.get(owner);
        var legacy=cipher.encrypt("user_profiles.profile",owner,owner,new ObjectMapper().writeValueAsString(
                Map.of("displayName","Legacy","penName","","onboardingGoals",List.of(),"avatarUrl",data)));
        rows.put(owner,new UserStore.Profile(owner,legacy,prior.timezone(),prior.locale(),null,0));
        assertThat(profiles.get(owner).avatarUrl()).isEqualTo(data);
        verifyNoInteractions(storage);
        profiles.migrateLegacyAvatar(owner);
        assertThat(profiles.get(owner).avatarUrl()).startsWith("https://images.example.test/");
        assertThat(profiles.get(owner).version()).isEqualTo(1);
        profiles.migrateLegacyAvatar(owner);
        verify(storage,times(1)).upload(any(),any());
    }

    @Test void lostCommitAcknowledgementDoesNotQueueTheAvatarAlreadyReferencedByTheProfile() throws Exception {
        doNothing().doNothing().doThrow(new org.springframework.transaction.TransactionSystemException("Synthetic lost acknowledgement"))
                .doNothing().when(manager).commit(any());
        assertThatThrownBy(() -> profiles.updateAvatar(owner,AvatarImageProcessorTest.syntheticPng(),"image/png",0))
                .isInstanceOf(org.springframework.transaction.TransactionSystemException.class);
        assertThat(profiles.get(owner).avatarUrl()).startsWith("https://images.example.test/");
        verify(assets,never()).queueDelete(any(),any(),any());
    }

}
