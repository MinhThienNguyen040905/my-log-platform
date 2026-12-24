package com.mylog.safety.api.response;

import com.mylog.safety.application.query.ClassifierCheck;

public record ClassifierCheckResponse(String state, String provider, String version) {
    public static ClassifierCheckResponse from(ClassifierCheck check) {
        return new ClassifierCheckResponse(check.state().name(), check.provider(), check.version());
    }
}
