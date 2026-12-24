package com.mylog.safety.api.request;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;

/** The admin states having done the check: contact against its official page, policy against its evaluation (UC-28). */
public record ConfirmSafetyReviewRequest(@NotNull @AssertTrue Boolean reviewConfirmed) {}
