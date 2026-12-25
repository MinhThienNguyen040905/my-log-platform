package com.mylog.keepsake.api.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** An empty text removes the sentence. */
public record SaveMotivationRequest(@NotNull @Size(max = 500) String text) {}
