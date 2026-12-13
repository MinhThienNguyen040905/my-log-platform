package com.mylog.insight.api.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.mylog.insight.application.query.ThinkingPatternView;

import java.time.LocalDate;

/** Follow-up of a card with a plan (spec/15 §4): TOT_LEN, CHUA_DOI or CHUA_DU; {@code final} after 28 days. */
public record PatternProgressResponse(String verdict, PatternCountResponse before, PatternCountResponse after,
                                      @JsonProperty("final") boolean completed, LocalDate checkedOn, String message) {
    static PatternProgressResponse from(ThinkingPatternView.Progress p) {
        return p == null ? null : new PatternProgressResponse(p.verdict(),
                new PatternCountResponse(p.beforeHits(), p.beforeTotal()),
                new PatternCountResponse(p.afterHits(), p.afterTotal()), p.completed(), p.checkedOn(), p.message());
    }
}
