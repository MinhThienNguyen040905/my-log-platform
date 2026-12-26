package com.mylog.user;

import com.mylog.user.application.*;
import com.mylog.identity.application.IdentityService;
import com.mylog.journal.application.AssetDeletionQueue;
import com.mylog.platform.crypto.TestCiphers;
import com.mylog.platform.web.DependencyUnavailableException;
import com.mylog.platform.web.ResourceNotFoundException;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class AccountDeletionAvatarTest {
    @Test void avatarIsDeletedAndImagesAreQueuedBeforePurgeAndFailureIsRetried() {
        var jobs=mock(DeletionStore.class); var purge=mock(AccountPurge.class);
        var files=mock(AssetDeletionQueue.class); var avatars=mock(ProfileAvatarCleanup.class);
        Instant now=Instant.parse("2026-12-06T00:00:00Z"); UUID id=UUID.randomUUID(), owner=UUID.randomUUID();
        var service=service(jobs,purge,files,avatars,mock(IdentityService.class),now,true);
        ReflectionTestUtils.setField(service,"appProfile","worker");
        when(jobs.claim(now)).thenReturn(Optional.of(new DeletionStore.Work(id,owner,1)));
        doThrow(new DependencyUnavailableException()).when(avatars).deleteAll(owner);
        service.poll();
        verify(purge,never()).purge(any()); verifyNoInteractions(files); verify(jobs).fail(eq(id),eq("CLEANUP_RETRY"),any());
        doNothing().when(avatars).deleteAll(owner);
        service.poll();
        var order=inOrder(avatars,files,purge,jobs);
        order.verify(avatars,times(2)).deleteAll(owner);
        order.verify(files).addAllOf(owner,now);
        order.verify(purge).purge(owner);
        order.verify(jobs).complete(id,now);
    }

    @Test void afterTenFailuresTheRequestIsMarkedStuckAndStillRetriedDaily() {
        var jobs=mock(DeletionStore.class); var avatars=mock(ProfileAvatarCleanup.class);
        Instant now=Instant.parse("2026-12-06T00:00:00Z"); UUID id=UUID.randomUUID(), owner=UUID.randomUUID();
        var service=service(jobs,mock(AccountPurge.class),mock(AssetDeletionQueue.class),avatars,mock(IdentityService.class),now,true);
        when(jobs.claim(now)).thenReturn(Optional.of(new DeletionStore.Work(id,owner,11)));
        doThrow(new DependencyUnavailableException()).when(avatars).deleteAll(owner);
        service.poll();
        verify(jobs).fail(id,"DELETION_STUCK",now.plusSeconds(86400));
    }

    @Test void anUnreadableAddressDoesNotBlockTheDeletion() {
        var jobs=mock(DeletionStore.class); var purge=mock(AccountPurge.class); var identity=mock(IdentityService.class);
        Instant now=Instant.parse("2026-12-06T00:00:00Z"); UUID id=UUID.randomUUID(), owner=UUID.randomUUID();
        var service=service(jobs,purge,mock(AssetDeletionQueue.class),mock(ProfileAvatarCleanup.class),identity,now,true);
        when(jobs.claim(now)).thenReturn(Optional.of(new DeletionStore.Work(id,owner,1)));
        when(identity.exportEmail(owner)).thenThrow(new IllegalStateException("synthetic decrypt failure"));
        service.poll();
        verify(purge).purge(owner); verify(jobs).complete(id,now);
    }

    @Test void switchedOffRefusesRequestsAndRunsNoWorker() {
        var jobs=mock(DeletionStore.class); var identity=mock(IdentityService.class);
        var service=service(jobs,mock(AccountPurge.class),mock(AssetDeletionQueue.class),mock(ProfileAvatarCleanup.class),
                identity,Instant.parse("2026-12-06T00:00:00Z"),false);
        assertThrows(ResourceNotFoundException.class,()->service.request(UUID.randomUUID(),null,"synthetic"));
        service.poll();
        verifyNoInteractions(jobs,identity);
    }

    private static AccountDeletionService service(DeletionStore jobs,AccountPurge purge,AssetDeletionQueue files,
            ProfileAvatarCleanup avatars,IdentityService identity,Instant now,boolean enabled) {
        return new AccountDeletionService(jobs,purge,files,avatars,identity,mock(UserProfileUseCase.class),TestCiphers.create(),
                UUID::randomUUID,Clock.fixed(now,ZoneOffset.UTC),new TransactionTemplate(mock(PlatformTransactionManager.class)),
                mock(ApplicationEventPublisher.class),enabled);
    }
}
