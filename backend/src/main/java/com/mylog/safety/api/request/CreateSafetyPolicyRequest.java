package com.mylog.safety.api.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** The rules and the classifier are filled in by the backend from what is running (UC-28). */
public record CreateSafetyPolicyRequest(@NotNull BigDecimal minConfidence, @NotBlank String evaluationRef) {}
