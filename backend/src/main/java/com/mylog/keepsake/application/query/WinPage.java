package com.mylog.keepsake.application.query;

import java.util.List;

public record WinPage(List<WinView> items, String nextCursor) {}
