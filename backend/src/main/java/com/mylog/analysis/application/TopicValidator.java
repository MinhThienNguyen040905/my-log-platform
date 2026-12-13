package com.mylog.analysis.application;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Accepts the journey reader's topics (spec/15 §3.2; port of {@code pattern-lab/lab/read.py accept_topics}):
 * a lower-case phrase of 1–{@value #MAX_TOPIC_WORDS} words that is not a feeling and not a private subject,
 * once per entry, at most {@value #MAX_TOPICS}. A quote that is not word for word in the entry is dropped but
 * the topic is kept (it still counts; there is just nothing to show). An unknown valence becomes 0.
 */
public final class TopicValidator {
    public static final int MAX_TOPICS = 4;
    static final int MAX_TOPIC_WORDS = 6;
    static final int MAX_SUBJECT_LENGTH = 80;
    private static final String EDGE = " .,:;\"'";
    private static final List<String> EMOTION_HEADS = List.of("tâm trạng", "cảm xúc", "cảm giác", "buồn", "vui", "lo",
            "sợ", "giận", "bực", "chán", "mệt", "căng thẳng", "stress", "áp lực", "hạnh phúc", "hồi hộp", "thất vọng",
            "cô đơn", "nhẹ nhõm", "khó chịu", "tủi");
    private static final List<String> PRIVATE_WORDS = List.of("người yêu", "bạn trai", "bạn gái", "chia tay", "hẹn hò",
            "crush", "chùa", "nhà thờ", "cầu nguyện", "đảng", "bầu cử", "chính trị", "nợ", "vay", "lương",
            "chứng khoán", "tiền nhà");

    private TopicValidator() {}

    /** Accepted topics have a normalized subject, a valence in -2..2 and a verbatim quote or null. */
    public static List<PatternExtractor.Topic> accept(List<PatternExtractor.Topic> raw, String title, String plainText) {
        if (raw == null || raw.isEmpty()) return List.of();
        String source = PatternSignalValidator.normalize((title == null ? "" : title) + "\n" + (plainText == null ? "" : plainText));
        List<PatternExtractor.Topic> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (PatternExtractor.Topic topic : raw) {
            if (topic == null) continue;
            String subject = normalizeSubject(topic.subject());
            int words = subject.isEmpty() ? 0 : subject.split(" ").length;
            if (words < 1 || words > MAX_TOPIC_WORDS || subject.length() > MAX_SUBJECT_LENGTH) continue;
            if (EMOTION_HEADS.stream().anyMatch(h -> subject.equals(h) || subject.startsWith(h + " "))) continue;
            if (PRIVATE_WORDS.stream().anyMatch(subject::contains)) continue;
            if (!seen.add(subject)) continue;
            String quote = PatternSignalValidator.unwrap(PatternSignalValidator.normalize(topic.quote()));
            boolean verbatim = quote.length() >= PatternSignalValidator.MIN_QUOTE_LENGTH && source.contains(quote);
            Integer valence = topic.valence();
            out.add(new PatternExtractor.Topic(subject, valence != null && valence >= -2 && valence <= 2 ? valence : 0,
                    verbatim ? PatternSignalValidator.shorten(quote) : null));
            if (out.size() == MAX_TOPICS) break;
        }
        return List.copyOf(out);
    }

    /** A group name from the provider: 1–6 words and not a feeling (spec/15 §4, lab {@code _valid_name}). */
    public static boolean isValidGroupName(String name) {
        if (name == null || name.isBlank() || name.length() > MAX_SUBJECT_LENGTH) return false;
        int words = name.strip().split("\\s+").length;
        return words <= MAX_TOPIC_WORDS && EMOTION_HEADS.stream().noneMatch(h -> name.equals(h) || name.startsWith(h + " "));
    }

    /** Whole-entry mood in -2..2, or null when the reader gave none or an invalid value. */
    public static Integer entryValence(Integer raw) {
        return raw != null && raw >= -2 && raw <= 2 ? raw : null;
    }

    /** The form compared for exact matches and hashed for lookup: spaces collapsed, lower case, no edge punctuation. */
    public static String normalizeSubject(String subject) {
        String out = PatternSignalValidator.normalize(subject).toLowerCase(Locale.ROOT);
        int start = 0, end = out.length();
        while (start < end && EDGE.indexOf(out.charAt(start)) >= 0) start++;
        while (end > start && EDGE.indexOf(out.charAt(end - 1)) >= 0) end--;
        return out.substring(start, end);
    }
}
