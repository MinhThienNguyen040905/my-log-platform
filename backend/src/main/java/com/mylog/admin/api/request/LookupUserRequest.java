package com.mylog.admin.api.request;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The address travels in the body, never in a URL, and is not part of any log or response. */
public record LookupUserRequest(@NotBlank @Email @Size(max = 254) String email) {
    @Override public String toString() { return "LookupUserRequest[email=<redacted>]"; }
}
