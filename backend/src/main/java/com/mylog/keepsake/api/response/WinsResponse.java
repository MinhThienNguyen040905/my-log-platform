package com.mylog.keepsake.api.response;

import java.util.List;

public record WinsResponse(List<WinResponse> items, String nextCursor) {}
