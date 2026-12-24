package com.mylog.safety.api.request;

import com.mylog.safety.application.AdminSafetyResourceStore.Content;
import jakarta.validation.constraints.NotBlank;

import java.util.UUID;

/** {@code replacesId}: the approved resource this draft will replace once approved. */
public record CreateSafetyResourceRequest(@NotBlank String resourceType, @NotBlank String name, String contactValue,
                                          String description, @NotBlank String sourceUrl, UUID replacesId) {
    public Content content() { return new Content(resourceType, name, contactValue, description, sourceUrl); }
}
