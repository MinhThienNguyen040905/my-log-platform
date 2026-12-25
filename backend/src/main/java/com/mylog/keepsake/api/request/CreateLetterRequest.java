package com.mylog.keepsake.api.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/** No {@code openOn} means the letter can be opened at any time. */
public record CreateLetterRequest(@Size(max = 100) String title, @NotBlank @Size(max = 5000) String body,
                                  LocalDate openOn) {}
