package com.mylog.user.infrastructure.storage;

import com.mylog.platform.web.DependencyUnavailableException;
import com.mylog.user.application.ProfileAvatarStorage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import java.util.UUID;

@Component
@ConditionalOnProperty(prefix = "mylog.cloudinary", name = "enabled", havingValue = "false", matchIfMissing = true)
class UnavailableProfileAvatarStorage implements ProfileAvatarStorage {
    @Override public String publicId(UUID id) { throw new DependencyUnavailableException(); }
    @Override public void upload(String publicId, byte[] jpeg) { throw new DependencyUnavailableException(); }
    @Override public String signedUrl(String publicId) { return null; }
    @Override public void delete(String publicId) { throw new DependencyUnavailableException(); }
}
