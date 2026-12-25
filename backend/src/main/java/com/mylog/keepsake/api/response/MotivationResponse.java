package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.MotivationView;

public record MotivationResponse(String text, long version) {
    public static MotivationResponse from(MotivationView view) { return new MotivationResponse(view.text(), view.version()); }
}
