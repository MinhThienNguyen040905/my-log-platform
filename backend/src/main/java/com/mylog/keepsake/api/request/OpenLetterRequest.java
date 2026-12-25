package com.mylog.keepsake.api.request;

/** {@code early} confirms opening a letter before its date. */
public record OpenLetterRequest(Boolean early) {}
