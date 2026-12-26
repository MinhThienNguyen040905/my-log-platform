package com.mylog.user;

import com.mylog.user.application.*;
import com.mylog.identity.application.IdentityService;
import com.mylog.journal.application.AssetDeletionQueue;
import com.mylog.platform.crypto.TestCiphers;
import com.mylog.platform.web.DependencyUnavailableException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class AccountDeletionAvatarTest {
    @Test void avatarIsDeletedAndImagesAreQueuedBeforePurgeAndFailureIsRetried() {
        var jobs=mock(DeletionStore.class); var purge=mock(AccountPurge.class);
        var files=mock(AssetDeletionQueue.class); var avatars=mock(ProfileAvatarCleanup.class);
        Instant now=Instant.parse("2026-12-06T00:00:00Z"); UUID id=UUID.randomUUID(), owner=UUID.randomUUID();
        var service=new AccountDeletionService(jobs,purge,files,avatars,mock(IdentityService.class),TestCiphers.create(),
                UUID::randomUUID,Clock.fixed(now,ZoneOffset.UTC),new TransactionTemplate(mock(PlatformTransactionManager.class)),true);
        ReflectionTestUtils.setField(service,"appProfile","worker");
        when(jobs.claim(now)).thenReturn(Optional.of(new DeletionStore.Work(id,owner,1)));
        doThrow(new DependencyUnavailableException()).when(avatars).deleteAll(owner);
        service.poll();
        verify(purge,never()).purge(any()); verifyNoInteractions(files); verify(jobs).fail(eq(id),any());
        doNothing().when(avatars).deleteAll(owner);
        service.poll();
        var order=inOrder(avatars,files,purge,jobs);
        order.verify(avatars,times(2)).deleteAll(owner);
        order.verify(files).addAllOf(owner,now);
        order.verify(purge).purge(owner);
        order.verify(jobs).complete(id,now);
    }
}
