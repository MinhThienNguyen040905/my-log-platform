package com.mylog.safety.api.request;

import com.mylog.safety.application.AdminSafetyResourceStore.Content;
import jakarta.validation.constraints.NotBlank;

/** The whole content of a draft: a missing optional field is cleared. */
public record UpdateSafetyResourceRequest(@NotBlank String resourceType, @NotBlank String name, String contactValue,
                                          String description, @NotBlank String sourceUrl) {
    public Content content() { return new Content(resourceType, name, contactValue, description, sourceUrl); }
}
