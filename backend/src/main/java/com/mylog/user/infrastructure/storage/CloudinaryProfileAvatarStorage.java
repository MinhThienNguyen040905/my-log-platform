package com.mylog.user.infrastructure.storage;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.mylog.platform.storage.CloudinaryProperties;
import com.mylog.platform.web.DependencyUnavailableException;
import com.mylog.user.application.ProfileAvatarStorage;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import java.util.UUID;

@Component
@ConditionalOnProperty(prefix = "mylog.cloudinary", name = "enabled", havingValue = "true")
public class CloudinaryProfileAvatarStorage implements ProfileAvatarStorage {
    private final ObjectProvider<Cloudinary> provider;
    private final CloudinaryProperties properties;
    public CloudinaryProfileAvatarStorage(ObjectProvider<Cloudinary> provider, CloudinaryProperties properties) {
        this.provider=provider; this.properties=properties;
    }
    @Override public String publicId(UUID id) { return properties.folder()+"/avatars/"+id; }
    @Override public void upload(String publicId, byte[] jpeg) {
        try {
            var result = cloudinary().uploader().upload(jpeg, ObjectUtils.asMap("public_id",publicId,
                    "resource_type","image","type","authenticated","overwrite",false));
            if (!publicId.equals(result.get("public_id")) || !"authenticated".equals(result.get("type")))
                throw new DependencyUnavailableException();
        } catch (Exception exception) { throw new DependencyUnavailableException(); }
    }
    @Override public String signedUrl(String publicId) {
        return cloudinary().url().secure(true).resourceType("image").type("authenticated")
                .signed(true).format("jpg").generate(publicId);
    }
    @Override public void delete(String publicId) {
        try {
            var result = cloudinary().uploader().destroy(publicId, ObjectUtils.asMap(
                    "resource_type","image","type","authenticated","invalidate",true));
            if (!"ok".equals(result.get("result")) && !"not found".equals(result.get("result")))
                throw new DependencyUnavailableException();
        } catch (Exception exception) { throw new DependencyUnavailableException(); }
    }
    private Cloudinary cloudinary() {
        var client = provider.getIfAvailable();
        if (client==null) throw new DependencyUnavailableException();
        return client;
    }
}
