package com.mylog.platform.image;

public record SanitizedImage(
        byte[] bytes,
        String format,
        String mimeType,
        int width,
        int height,
        byte[] sha256
) {}

