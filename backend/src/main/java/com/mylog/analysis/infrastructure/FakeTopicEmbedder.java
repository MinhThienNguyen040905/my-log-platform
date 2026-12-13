package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicEmbedder;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.zip.CRC32;

/**
 * Bag-of-words vectors for local development and tests: texts sharing words are similar. No network, not a
 * quality baseline; exists so the grouping step can run without Ollama.
 */
final class FakeTopicEmbedder implements TopicEmbedder {
    @Override
    public List<float[]> embed(List<String> texts) {
        List<float[]> out = new ArrayList<>(texts.size());
        for (String text : texts) {
            float[] vector = new float[DIMENSIONS];
            for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
                if (word.isEmpty()) continue;
                CRC32 crc = new CRC32();
                crc.update(word.getBytes(StandardCharsets.UTF_8));
                vector[(int) (crc.getValue() % DIMENSIONS)] += 1f;
            }
            out.add(vector);
        }
        return out;
    }
}
