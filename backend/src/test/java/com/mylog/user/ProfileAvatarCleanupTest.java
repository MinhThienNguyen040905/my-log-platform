package com.mylog.user;

import com.mylog.user.application.*;
import com.mylog.platform.web.DependencyUnavailableException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.assertj.core.api.Assertions.*;

class ProfileAvatarCleanupTest {
    final ProfileAvatarAssetStore assets=mock(ProfileAvatarAssetStore.class);
    final ProfileAvatarStorage storage=mock(ProfileAvatarStorage.class);
    final TransactionTemplate tx=new TransactionTemplate(mock(PlatformTransactionManager.class));
    final Instant now=Instant.parse("2026-12-06T00:00:00Z");
    final Clock clock=Clock.fixed(now,ZoneOffset.UTC);
    final ProfileAvatarCleanup cleanup=new ProfileAvatarCleanup(assets,storage,tx,clock);
    final UUID owner=UUID.randomUUID(), id=UUID.randomUUID();
    final ProfileAvatarAssetStore.Asset work=new ProfileAvatarAssetStore.Asset(id,owner,"test/avatar","DELETING",2,now);

    @Test void successfulAndMissingObjectsAreCompletedButProviderFailuresKeepWorkForRetry() {
        ReflectionTestUtils.setField(cleanup,"enabled",true);
        when(assets.claim(now)).thenReturn(Optional.of(work),Optional.empty());
        doThrow(new DependencyUnavailableException()).when(storage).delete("test/avatar");
        cleanup.poll();
        verify(assets).retry(id,2,now.plusSeconds(240));
        verify(assets,never()).complete(any(),anyInt());
        doNothing().when(storage).delete("test/avatar");
        when(assets.claim(now)).thenReturn(Optional.of(work),Optional.empty());
        cleanup.poll();
        verify(assets).complete(id,2);
    }
    @Test void disabledAndApiWorkersDoNotClaim() {
        cleanup.poll();
        ReflectionTestUtils.setField(cleanup,"enabled",true);
        ReflectionTestUtils.setField(cleanup,"appProfile","api");
        cleanup.poll();
        verifyNoInteractions(assets,storage);
    }
    @Test void accountPurgeWaitsForInFlightUploadAndDoesNotLoseFailedDeletion() {
        when(assets.listOwned(owner)).thenReturn(List.of(new ProfileAvatarAssetStore.Asset(
                id,owner,"test/avatar","UPLOADING",0,now.plusSeconds(3600))));
        assertThatThrownBy(() -> cleanup.deleteAll(owner)).isInstanceOf(DependencyUnavailableException.class);
        verifyNoInteractions(storage);
        when(assets.listOwned(owner)).thenReturn(List.of(work));
        doThrow(new DependencyUnavailableException()).when(storage).delete(any());
        assertThatThrownBy(() -> cleanup.deleteAll(owner)).isInstanceOf(DependencyUnavailableException.class);
        verify(assets,never()).removeOwned(any(),any());
        doNothing().when(storage).delete(any());
        cleanup.deleteAll(owner);
        var order=inOrder(storage,assets);
        order.verify(storage).delete("test/avatar");
        order.verify(assets).removeOwned(owner,id);
    }
    @Test void migrationPagesAndDefersConflictsWithoutBlockingOtherProfiles() {
        var users=mock(UserStore.class);
        var profiles=mock(UserProfileService.class);
        var worker=new ProfileAvatarMigrationWorker(users,profiles,tx,clock);
        ReflectionTestUtils.setField(worker,"enabled",true);
        when(users.listUserIds(null,20)).thenReturn(List.of(owner,id));
        doThrow(new DependencyUnavailableException()).when(profiles).migrateLegacyAvatar(owner);
        worker.poll(); worker.poll();
        verify(profiles).migrateLegacyAvatar(owner);
        verify(profiles).migrateLegacyAvatar(id);
        verify(users,times(1)).listUserIds(null,20);
    }
}
