package com.mylog.insight.application.query;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * A live pattern card. {@code contentReviewed} is false while the explanation and steps come from the draft texts
 * rather than an approved knowledge article. Journey fields (spec/15 §7.4): {@code type} THINKING, EMOTION_LINK
 * or FADED; {@code direction} NEG/POS for EMOTION_LINK; {@code topicLabel} null for THINKING; {@code progress}
 * null without a plan or for card types that are not followed up.
 */
public record ThinkingPatternView(UUID id, String code, String name, String narrative, String explanation,
                                  List<String> steps, List<Quote> quotes, int entryCount, int weekCount,
                                  LocalDate periodStart, LocalDate periodEnd, String feedback, UUID planGoalId,
                                  Instant planStartedAt, String generatedBy, UUID knowledgeVersionId,
                                  boolean contentReviewed, Instant createdAt, Instant updatedAt, String type,
                                  String direction, String topicLabel, Stats stats, Progress progress) {
    public record Quote(String text, LocalDate date) {}

    public record Stats(Integer hits, int total, BigDecimal baseRate, Integer silenceDays) {}

    public record Progress(String verdict, int beforeHits, int beforeTotal, int afterHits, int afterTotal,
                           boolean completed, LocalDate checkedOn, String message) {}
}
