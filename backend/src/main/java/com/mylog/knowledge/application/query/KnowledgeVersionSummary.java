package com.mylog.knowledge.application.query;

import java.time.Instant;

/** {@code reasonCode} is why the version was rejected or archived. */
public record KnowledgeVersionSummary(int version, String title, String status, String reasonCode,
                                      Instant updatedAt) {}
