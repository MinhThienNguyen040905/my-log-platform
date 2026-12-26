package com.mylog.journal.infrastructure;

import com.cloudinary.Cloudinary;
import com.cloudinary.Uploader;
import com.mylog.platform.storage.CloudinaryProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

import java.io.IOException;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class CloudinaryAssetStorageTest {
    private final Uploader uploader = mock(Uploader.class);
    private final Cloudinary cloudinary = mock(Cloudinary.class);

    @Test void deletionCountsOnlyWhenCloudinaryConfirmsIt() throws Exception {
        when(cloudinary.uploader()).thenReturn(uploader);
        var storage = storage(Map.of("cloudinary", cloudinary));
        when(uploader.destroy(eq("mylog/a/b"), any())).thenReturn(Map.of("result", "ok")).thenReturn(Map.of("result", "not found"))
                .thenReturn(Map.of("result", "error")).thenThrow(new IOException("synthetic outage"));
        assertDoesNotThrow(() -> storage.delete("mylog/a/b", "IMAGE", "AUTHENTICATED"));
        assertDoesNotThrow(() -> storage.delete("mylog/a/b", "IMAGE", "AUTHENTICATED"));
        assertThrows(IllegalStateException.class, () -> storage.delete("mylog/a/b", "IMAGE", "AUTHENTICATED"));
        assertThrows(IllegalStateException.class, () -> storage.delete("mylog/a/b", "IMAGE", "AUTHENTICATED"));
        assertThrows(IllegalStateException.class, () -> storage(Map.of()).delete("mylog/a/b", "IMAGE", "AUTHENTICATED"));
    }

    private static CloudinaryAssetStorage storage(Map<String, Object> beans) {
        return new CloudinaryAssetStorage(new StaticListableBeanFactory(beans).getBeanProvider(Cloudinary.class),
                mock(CloudinaryProperties.class));
    }
}
