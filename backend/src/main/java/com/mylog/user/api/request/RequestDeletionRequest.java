package com.mylog.user.api.request;

import jakarta.validation.constraints.Size;

/** {@code password} is needed only by accounts that have one; the others must have signed in recently. */
public record RequestDeletionRequest(@Size(max = 128) String password) {}
