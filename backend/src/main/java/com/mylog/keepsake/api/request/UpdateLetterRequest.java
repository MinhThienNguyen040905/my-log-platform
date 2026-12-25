package com.mylog.keepsake.api.request;

import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/** Omitted fields stay as they are; {@code anytime: true} removes the opening date. */
public record UpdateLetterRequest(@Size(max = 100) String title, @Size(max = 5000) String body, LocalDate openOn,
                                  Boolean anytime) {}
