package com.mylog.safety.application.query;

/** Provider and version are null unless the classifier answered. */
public record ClassifierCheck(State state, String provider, String version) {
    /** NOT_ALLOWED: something other than the project's own classifier answered, such as the local stand-in. */
    public enum State { READY, NOT_CONFIGURED, UNAVAILABLE, NOT_ALLOWED }
}
