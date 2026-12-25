package com.mylog.keepsake.api.response;

/** {@code journalWinsAvailable}: this server can look for small wins in journal entries. */
public record KeepsakePreferencesResponse(boolean letterDueCard, boolean journalWinsAvailable) {}
