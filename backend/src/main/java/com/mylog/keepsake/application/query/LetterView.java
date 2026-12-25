package com.mylog.keepsake.application.query;

/** {@code body} is null while the letter is still closed; {@code showSupport} asks the client to show support resources. */
public record LetterView(LetterSummaryView letter, String body, boolean showSupport) {}
