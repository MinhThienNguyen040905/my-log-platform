package com.mylog.keepsake.api.request;

import jakarta.validation.constraints.NotNull;

public record UpdateKeepsakePreferencesRequest(@NotNull Boolean letterDueCard) {}
