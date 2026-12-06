package com.mylog.user.application;

import java.util.UUID;

/** External avatar bytes. Implementations must propagate deletion failures for durable retry. */
public interface ProfileAvatarStorage {
    String publicId(UUID assetId);
    void upload(String publicId, byte[] jpeg);
    String signedUrl(String publicId);
    void delete(String publicId);
}
