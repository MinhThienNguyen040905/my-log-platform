package com.mylog.analysis.application;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Persistence port for the journey's persistent topic groups (V25). Text comes back decrypted, in memory only. */
public interface TopicGroupStore {
    /** A group; {@code status} ACTIVE or MERGED (then {@code mergedIntoId} is set). Ordered oldest first. */
    record Group(UUID id, String name, String status, UUID mergedIntoId) {}

    /**
     * A topic signal of a readable entry (saved, not deleted, risk NORMAL/LOW). {@code groupId} is null until
     * grouped and otherwise always an ACTIVE group (merges re-point members). {@code contextEmbedding} is the
     * stored vector of "subject: quote", or null.
     */
    record Member(UUID signalId, UUID entryId, LocalDate date, String subject, String quote, UUID groupId,
                  float[] contextEmbedding) {}

    record State(List<Group> groups, List<Member> members) {}

    record NewGroup(UUID id, String name) {}
    record Assign(UUID signalId, UUID groupId) {}
    record Embedding(UUID signalId, float[] vector) {}
    record MergeGroups(UUID sourceId, UUID targetId) {}
    record Rename(UUID groupId, String oldName, String newName) {}

    /** All changes of one weekly step; dated {@code effectiveOn} (the user's local date). */
    record Changes(LocalDate effectiveOn, List<NewGroup> newGroups, List<Assign> assignments,
                   List<Embedding> embeddings, List<MergeGroups> merges, List<Rename> renames) {
        public boolean isEmpty() {
            return newGroups.isEmpty() && assignments.isEmpty() && embeddings.isEmpty() && merges.isEmpty()
                    && renames.isEmpty();
        }
    }

    State load(UUID userId);

    /**
     * Applies the changes in one transaction: new groups (names encrypted), first group of each signal kept as
     * its origin, embeddings, merges (members re-pointed to the target, source marked MERGED, MERGE event) and
     * renames (RENAME event with the old name encrypted). Signals already assigned elsewhere are left as they are.
     */
    void apply(UUID userId, Changes changes, Instant now);

    /** Provider metadata only (operation TOPIC_GROUPING or TOPIC_MERGE); never prompt or text. */
    void recordUsage(UUID userId, String operation, TopicGroupingAi.Result<?> result, long latencyMs, Instant now);
}
