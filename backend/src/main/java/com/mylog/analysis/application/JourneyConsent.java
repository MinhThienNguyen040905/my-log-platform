package com.mylog.analysis.application;

import com.mylog.user.application.query.ConsentView;

import java.util.List;

/**
 * Consent scope of the reflection journey (spec/15 §7.3). The journey shares the THINKING_PATTERNS opt-in;
 * only an agreement to document version {@value #DOCUMENT_VERSION}, whose wording covers topics and the mood
 * around them, allows topics to be kept. An agreement to an older version keeps the thinking-pattern part only.
 * Provider calls additionally need AI_PROCESSING, checked by the caller before every call.
 */
public final class JourneyConsent {
    public static final String TYPE = "THINKING_PATTERNS";
    public static final String DOCUMENT_VERSION = "jr-v1";

    public enum Scope { NONE, THINKING_ONLY, JOURNEY }

    private JourneyConsent() {}

    /** {@code consents}: the latest decision per type, as returned by the profile use case. */
    public static Scope scope(List<ConsentView> consents) {
        return consents.stream().filter(c -> TYPE.equals(c.type()) && c.granted()).findFirst()
                .map(c -> DOCUMENT_VERSION.equals(c.documentVersion()) ? Scope.JOURNEY : Scope.THINKING_ONLY)
                .orElse(Scope.NONE);
    }
}
