package com.mylog.analysis;

import com.mylog.analysis.application.SmallWinQuotes;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Only the writer's own whole sentences get through. Synthetic text. */
class SmallWinQuotesTest {
    private static final String TEXT = "Sáng mưa.  Mình đã gọi\u00a0cho mẹ. Giá mà mình đã ngủ sớm hơn!\nTối nay mình đã nấu cơm";

    @Test void keepsTheWholeSentenceSoACutCannotChangeItsMeaning() {
        assertEquals(Optional.of("Giá mà mình đã ngủ sớm hơn!"), pick("mình đã ngủ sớm"));
        assertEquals(Optional.of("Tối nay mình đã nấu cơm"), pick("“Tối nay mình đã nấu cơm”"));
    }

    @Test void dropsInventedReworkedMergedAndTinyQuotes() {
        assertEquals(Optional.empty(), pick("Bạn là người chiến thắng."));
        assertEquals(Optional.empty(), pick("Mình đã gọi điện cho mẹ."));
        assertEquals(Optional.empty(), pick("ngủ sớm hơn! Tối nay mình đã nấu cơm"));
        assertEquals(Optional.empty(), pick("mưa"));
        assertEquals(Optional.empty(), SmallWinQuotes.firstSentence(null, TEXT));
        assertEquals(Optional.empty(), SmallWinQuotes.firstSentence(List.of("a".repeat(301)), "a".repeat(301)));
    }

    @Test void takesTheFirstQuoteThatHolds() {
        assertEquals(Optional.of("Tối nay mình đã nấu cơm"), pick("Không có trong bài này.", "Tối nay mình đã nấu cơm", "Sáng mưa."));
    }

    private static Optional<String> pick(String... quotes) { return SmallWinQuotes.firstSentence(List.of(quotes), TEXT); }
}
