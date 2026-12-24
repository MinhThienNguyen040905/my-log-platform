package com.mylog.reporting.api.response;

/** Configuration availability, not a worker health check. Saved snapshots remain readable when false. */
public record ReportAvailabilityResponse(boolean enabled) {}
