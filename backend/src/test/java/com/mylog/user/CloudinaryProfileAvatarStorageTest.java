package com.mylog.user;

import com.cloudinary.Cloudinary;
import com.cloudinary.Uploader;
import com.mylog.platform.storage.CloudinaryProperties;
import com.mylog.platform.web.DependencyUnavailableException;
import com.mylog.user.infrastructure.storage.CloudinaryProfileAvatarStorage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class CloudinaryProfileAvatarStorageTest {
    @SuppressWarnings("unchecked") final ObjectProvider<Cloudinary> provider=mock(ObjectProvider.class);
    final Cloudinary cloud=mock(Cloudinary.class);
    final Uploader uploader=mock(Uploader.class);
    final CloudinaryProfileAvatarStorage storage=new CloudinaryProfileAvatarStorage(provider,
            new CloudinaryProperties(true,"synthetic-cloud","synthetic-key","synthetic-secret","test"));

    @Test void uploadsAuthenticatedJpegWithoutOverwritingAndUsesRandomAssetPath() throws Exception {
        when(provider.getIfAvailable()).thenReturn(cloud);
        when(cloud.uploader()).thenReturn(uploader);
        UUID id=UUID.randomUUID(); String publicId=storage.publicId(id);
        assertThat(publicId).isEqualTo("test/avatars/"+id);
        when(uploader.upload(any(byte[].class),anyMap())).thenReturn(Map.of("public_id",publicId,"type","authenticated"));
        byte[] jpeg={1,2}; storage.upload(publicId,jpeg);
        verify(uploader).upload(eq(jpeg),argThat(options -> "authenticated".equals(options.get("type"))
                && "image".equals(options.get("resource_type")) && Boolean.FALSE.equals(options.get("overwrite"))));
    }
    @Test void deletionIsIdempotentAndErrorsAreSanitizedForRetry() throws Exception {
        when(provider.getIfAvailable()).thenReturn(cloud); when(cloud.uploader()).thenReturn(uploader);
        when(uploader.destroy(anyString(),anyMap())).thenReturn(Map.of("result","not found"));
        storage.delete("test/avatar");
        when(uploader.destroy(anyString(),anyMap())).thenReturn(Map.of("result","error"));
        assertThatThrownBy(() -> storage.delete("test/avatar")).isInstanceOf(DependencyUnavailableException.class).hasNoCause();
        when(uploader.upload(any(byte[].class),anyMap())).thenThrow(new IOException("synthetic provider details"));
        assertThatThrownBy(() -> storage.upload("test/avatar",new byte[]{1})).isInstanceOf(DependencyUnavailableException.class)
                .hasNoCause().hasMessageNotContaining("provider details");
    }
    @Test void signsHttpsAuthenticatedOriginalWithoutProviderNetworkCall() {
        when(provider.getIfAvailable()).thenReturn(new Cloudinary(Map.of("cloud_name","synthetic-cloud",
                "api_key","synthetic-key","api_secret","synthetic-secret")));
        assertThat(storage.signedUrl("test/avatar")).startsWith("https://res.cloudinary.com/synthetic-cloud/image/authenticated/s--")
                .contains("/test/avatar.jpg");
    }
}
