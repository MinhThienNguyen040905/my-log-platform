package com.mylog.keepsake;

import com.mylog.keepsake.domain.Achievement;
import com.mylog.keepsake.domain.Achievement.Activity;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import static com.mylog.keepsake.domain.Achievement.*;
import static org.junit.jupiter.api.Assertions.*;

class AchievementTest {
    private static final LocalDate START = LocalDate.of(2026, 1, 1);

    @Test void nothingDoneEarnsNothing() {
        assertTrue(earned(List.of(), 0, 0).isEmpty());
    }

    @Test void writingDaysAddUpWithoutBeingConsecutive() {
        for (var step : Map.of(FIRST_ENTRY, 1, DAYS_7, 7, DAYS_30, 30, DAYS_100, 100, DAYS_365, 365).entrySet()) {
            int count = step.getValue();
            assertFalse(earned(everyOtherDay(count - 1), 0, 0).containsKey(step.getKey()), step.getKey() + " just below");
            assertEquals(START.plusDays(2L * (count - 1)), earned(everyOtherDay(count + 3), 0, 0).get(step.getKey()),
                    step.getKey() + " on the day it was reached");
        }
        assertFalse(earned(everyOtherDay(400), 0, 0).containsKey(CAME_BACK));
    }

    @Test void comingBackNeedsFourteenDaysOff() {
        assertFalse(earned(List.of(START, START.plusDays(14)), 0, 0).containsKey(CAME_BACK), "13 days off");
        assertEquals(START.plusDays(15), earned(List.of(START, START.plusDays(15), START.plusDays(60)), 0, 0).get(CAME_BACK));
    }

    @Test void habitsAndWinsHaveTheirThresholds() {
        assertEquals(EnumSet.noneOf(Achievement.class), codes(earned(List.of(), 9, 4)));
        assertEquals(EnumSet.of(HABIT_10, WINS_5), codes(earned(List.of(), 10, 5)));
        assertEquals(EnumSet.of(HABIT_10, WINS_5), codes(earned(List.of(), 49, 19)));
        assertEquals(EnumSet.of(HABIT_10, HABIT_50, WINS_5, WINS_20), codes(earned(List.of(), 50, 20)));
    }

    @Test void firstsKeepTheirOwnDay() {
        var result = Achievement.earned(new Activity(List.of(), START, START.plusDays(1), START.plusDays(2), List.of(), List.of()));
        assertEquals(Map.of(FIRST_CHECKIN, START, FIRST_LETTER, START.plusDays(1), GOAL_DONE, START.plusDays(2)), result);
    }

    private static Map<Achievement, LocalDate> earned(List<LocalDate> days, int completions, int wins) {
        return Achievement.earned(new Activity(days, null, null, null,
                Collections.nCopies(completions, START), Collections.nCopies(wins, START)));
    }
    private static EnumSet<Achievement> codes(Map<Achievement, LocalDate> earned) {
        var result = EnumSet.noneOf(Achievement.class);
        result.addAll(earned.keySet());
        return result;
    }
    private static List<LocalDate> everyOtherDay(int count) {
        return IntStream.range(0, count).mapToObj(i -> START.plusDays(2L * i)).toList();
    }
}
