package com.mylog.admin.api.request;

import jakarta.validation.constraints.NotBlank;
import java.time.Instant;

/** {@code plan} FREE or PRO; {@code expiresAt} null keeps Pro without an end date and must be null for FREE (UC-30). */
public record ChangePlanRequest(@NotBlank String plan, Instant expiresAt, @NotBlank String reasonCode) {}
