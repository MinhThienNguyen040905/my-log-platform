package com.mylog.analysis.application;

import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Turns reader output into the user's own words: the quote must appear word for word inside one sentence of the
 * entry, and that whole sentence is kept, so a cut such as "mình đã đi" out of "giá mà mình đã đi" cannot
 * change its meaning. Anything else is dropped.
 */
public final class SmallWinQuotes {
    static final int MIN_LENGTH = 8;
    static final int MAX_LENGTH = 300;
    private static final Pattern SENTENCE_END = Pattern.compile("(?<=[.!?…])\\s+|\\R+");

    private SmallWinQuotes() {}

    public static Optional<String> firstSentence(List<String> quotes, String plainText) {
        if (quotes == null || plainText == null) return Optional.empty();
        List<String> sentences = SENTENCE_END.splitAsStream(plainText).map(PatternSignalValidator::normalize).toList();
        for (String raw : quotes) {
            String quote = PatternSignalValidator.unwrap(PatternSignalValidator.normalize(raw));
            if (quote.length() < MIN_LENGTH) continue;
            var sentence = sentences.stream().filter(s -> s.contains(quote)).findFirst();
            if (sentence.isPresent() && sentence.get().length() <= MAX_LENGTH) return sentence;
        }
        return Optional.empty();
    }
}
