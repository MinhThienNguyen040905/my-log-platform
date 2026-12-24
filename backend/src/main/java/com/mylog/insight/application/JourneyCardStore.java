package com.mylog.insight.application;

import com.mylog.analysis.application.TopicGroupingAi;
import com.mylog.insight.domain.JourneyCardRules;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Persistence port of journey cards (spec/15 §7.2): reads the journey reading (topics, thinking-pattern signals),
 * topic groups and stored cards of one user, writes cards, evidence, FADED checks and follow-up rows. Topic
 * labels and quotes are encrypted; nothing here is logged.
 */
public interface JourneyCardStore {
    /** Decrypted texts of one topic signal, for the FADED prompt only. */
    record TopicText(String subject, String quote) {}

    /** A stored card with what the service needs besides the rules' view. */
    record StoredCard(JourneyCardRules.Card card, String label, LocalDate planStartedOn, boolean progressFinal) {}

    /**
     * Everything one night needs: readable entries read by the journey reader from {@code from} to {@code to},
     * their grouped topics and thinking-pattern signals, and every card of the user (labels decrypted for live
     * cards only).
     */
    record Snapshot(JourneyCardRules.Input input, List<StoredCard> cards) {}

    /** A live card as the API shows it; texts decrypted for the owner, quotes newest first. */
    record CardRow(UUID id, JourneyCardRules.Type type, String code, String label, LocalDate periodStart,
                   LocalDate periodEnd, String feedback, int entryCount, int weekCount, Integer hitCount,
                   BigDecimal baseRate, Integer silenceDays, String narrative, String generatedBy,
                   UUID knowledgeVersionId, UUID planGoalId, Instant planStartedAt, Instant createdAt,
                   Instant updatedAt, List<ThinkingPatternStore.Quote> quotes, ProgressRow progress) {}

    record ProgressRow(String verdict, int beforeHits, int beforeTotal, int afterHits, int afterTotal,
                       boolean completed, LocalDate checkedOn) {}

    record FadedCheck(UUID groupId, LocalDate lastMention, LocalDate checkedOn, String kind, boolean stillMentioned) {}

    /** Values written for a created or refreshed card; {@code label} is only written on creation. */
    record Write(JourneyCardRules.Type type, String code, UUID groupId, String label, LocalDate periodStart,
                 LocalDate periodEnd, String timezone, int entryCount, int weekCount, BigDecimal averageConfidence,
                 Integer hitCount, BigDecimal baseRate, Integer silenceDays, String narrative, UUID knowledgeVersionId,
                 List<UUID> topicEvidence, Set<UUID> topicQuotes, List<UUID> thoughtEvidence, Set<UUID> thoughtQuotes) {}

    /** Live cards of every type, oldest first. */
    List<CardRow> active(UUID userId);

    /** One live card of the user. */
    Optional<CardRow> findActive(UUID userId, UUID cardId);

    /** Serialises card refreshes of one user; the same lock as the 06 refresh. */
    void lock(UUID userId);

    Snapshot load(UUID userId, LocalDate from, LocalDate to, String readingVersion, String timezone);

    /** Current name of an ACTIVE group of the user. */
    Optional<String> groupName(UUID userId, UUID groupId);

    /** Decrypted subject and quote of the user's topic signals. */
    Map<UUID, TopicText> topicTexts(UUID userId, Collection<UUID> signalIds);

    /** The stored answers of the user. */
    List<FadedCheck> fadedChecks(UUID userId);

    void saveFadedCheck(UUID userId, FadedCheck check, String promptVersion, Instant now);

    Optional<UUID> approvedKnowledgeVersion(String topicCode, String locale, Instant now);

    void supersede(UUID userId, List<UUID> cardIds, Instant now);

    void retarget(UUID userId, UUID cardId, UUID groupId, Instant now);

    UUID create(UUID userId, String taxonomyVersion, Write write, Instant now);

    void update(UUID userId, UUID cardId, Write write, Instant now);

    /** A FADED card that stays live: new silence and sentence. */
    void refreshSilence(UUID userId, UUID cardId, int silenceDays, String narrative, Instant now);

    void saveProgress(UUID userId, UUID cardId, LocalDate checkedOn, JourneyCardRules.Progress progress, Instant now);

    /** Provider metadata only (operation FADED_CHECK); never prompt or text. */
    void recordUsage(UUID userId, String operation, TopicGroupingAi.Result<?> result, long latencyMs, Instant now);
}
