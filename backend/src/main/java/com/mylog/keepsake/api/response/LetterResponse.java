package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.LetterView;

public record LetterResponse(LetterSummaryResponse letter, String body, boolean showSupport) {
    public static LetterResponse from(LetterView view) {
        return new LetterResponse(LetterSummaryResponse.from(view.letter()), view.body(), view.showSupport());
    }
}
