package com.mylog.export.api.request;
/** {@code password} is absent for passwordless (Google) accounts, which need a recent sign-in instead. */
public record AuthorizeDownloadRequest(String password) {}
