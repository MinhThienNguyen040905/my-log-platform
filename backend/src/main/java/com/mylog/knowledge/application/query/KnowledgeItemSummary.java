package com.mylog.knowledge.application.query;

import java.time.Instant;
import java.util.UUID;

/**
 * One row of the admin list, without the article text. {@code version}, {@code title}, {@code status} and
 * {@code updatedAt} describe the newest version that matches the status filter.
 */
public record KnowledgeItemSummary(UUID itemId, String slug, String topicCode, String locale, String title,
                                   int version, String status, int latestVersion, Integer approvedVersion,
                                   Instant updatedAt) {}
