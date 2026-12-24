package com.mylog.safety.application.query;

import java.time.Instant;
import java.util.UUID;

/** {@code visible}: users see it now. {@code verifyDueAt}: when the contact must be checked again. */
public record AdminSafetyResourceView(UUID id, String resourceType, String name, String contactValue,
                                      String description, String sourceUrl, String locale, String countryCode,
                                      String status, int version, UUID replacesId, Instant verifiedAt,
                                      Instant verifyDueAt, boolean visible, Instant createdAt, Instant updatedAt) {}
