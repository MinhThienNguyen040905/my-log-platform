package com.mylog.insight.api.response;

import com.mylog.insight.application.query.ThinkingPatternView;

import java.math.BigDecimal;

public record PatternStatsResponse(Integer hits, int total, BigDecimal baseRate, Integer silenceDays) {
    static PatternStatsResponse from(ThinkingPatternView.Stats s) {
        return s == null ? null : new PatternStatsResponse(s.hits(), s.total(), s.baseRate(), s.silenceDays());
    }
}
