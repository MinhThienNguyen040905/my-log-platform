package com.mylog.analysis.application;

import java.util.List;

/**
 * Embeds short topic texts for the journey's grouping step (bge-m3, spec/15 §7.5). The provider must run in the
 * internal network; topic text is sensitive. Returns null on any provider problem so the caller can skip.
 */
public interface TopicEmbedder {
    int DIMENSIONS = 1024;

    /** One vector per text, in order, each of {@link #DIMENSIONS} values; null when embedding failed. */
    List<float[]> embed(List<String> texts);
}
