package com.mylog.safety.api.request;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;

/** The admin states having compared the contact with the official page (UC-28). */
public record ConfirmSafetyReviewRequest(@NotNull @AssertTrue Boolean reviewConfirmed) {}
