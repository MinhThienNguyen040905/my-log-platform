package com.mylog.safety.application;

import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Curated risk phrases only: no classifier, no network, nothing stored. It misses gently worded text, so a
 * caller must not read "no match" as "safe".
 */
public final class SafetyPhraseRules {
    public static final String VERSION = "m2-curated-draft-v1";
    private static final Pattern CRITICAL = Pattern.compile(
            "\\b(kill myself now|end my life now|suicide tonight)\\b|(?:tự tử|tự sát).{0,40}(?:ngay|tối nay|hôm nay)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern HIGH = Pattern.compile(
            "\\b(kill myself|end my life|want to die|self harm)\\b|(?:muốn chết|không muốn sống|tự tử|tự sát|tự hại)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private SafetyPhraseRules() {}

    /** {@code CRITICAL} or {@code HIGH} when a phrase matches, otherwise empty. */
    public static Optional<RiskLevel> match(String plainText) {
        String normalized = plainText.toLowerCase(Locale.ROOT);
        if (CRITICAL.matcher(normalized).find()) return Optional.of(RiskLevel.CRITICAL);
        if (HIGH.matcher(normalized).find()) return Optional.of(RiskLevel.HIGH);
        return Optional.empty();
    }
}
