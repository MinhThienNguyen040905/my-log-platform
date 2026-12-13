package com.mylog.insight.api.response;

import com.mylog.insight.application.query.ThinkingPatternView;

import java.util.List;

/** {@code consentScope}: NONE, THINKING_ONLY or JOURNEY (spec/15 §7.3), so the client can ask for the new consent. */
public record PatternListResponse(List<PatternResponse> items, String consentScope) {
    public static PatternListResponse from(List<ThinkingPatternView> views, String consentScope) {
        return new PatternListResponse(views.stream().map(PatternResponse::from).toList(), consentScope);
    }
}
