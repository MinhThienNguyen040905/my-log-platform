package com.mylog.analysis.application;

import java.util.UUID;

/** Persistence port for the journey's topic data (V25): topic signals, topic groups and their history. */
public interface TopicDataStore {
    /** Counts of what {@link #purge} removed; metadata only. */
    record Purged(int topicSignals, int groups) {}

    /**
     * Deletes the user's topic signals with their embeddings, topic groups, group events and FADED checks, and
     * marks every extraction as read without topics so entries are read again if journey consent returns
     * (spec/15 §7.2). Cards stay; their link to a deleted group becomes null.
     */
    Purged purge(UUID userId);

    /** True when the user still has topic data that {@link #purge} would delete. */
    boolean hasTopicData(UUID userId);
}
