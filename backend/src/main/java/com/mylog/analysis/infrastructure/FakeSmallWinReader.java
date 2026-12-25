package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.SmallWinReader;

import java.math.BigDecimal;
import java.util.regex.Pattern;

/** Keyword rule for local development and tests: no network and not a quality baseline. */
final class FakeSmallWinReader implements SmallWinReader {
    private static final Pattern WIN = Pattern.compile("(?iu)[^.!?…\\n]*(?:mình|tôi) đã (?:dám|đi|nói|xin|ngủ|nấu|hoàn thành|nghỉ|gọi)[^.!?…\\n]*[.!?…]?");

    @Override public Result read(String title, String plainText) {
        var quotes = WIN.matcher(plainText == null ? "" : plainText).results().map(match -> match.group().strip()).toList();
        return new Result(true, quotes, "fake", "keyword-rules", 0, 0, BigDecimal.ZERO);
    }
}
