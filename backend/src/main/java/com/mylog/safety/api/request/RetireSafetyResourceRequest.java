package com.mylog.safety.api.request;

import jakarta.validation.constraints.NotBlank;

public record RetireSafetyResourceRequest(@NotBlank String reasonCode) {}
