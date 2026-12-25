package com.mylog.keepsake.domain;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * Achievements count things the user did, never moods, text or AI results. Days add up and need not be
 * consecutive. The names are stored, so do not rename them.
 */
public enum Achievement {
    FIRST_ENTRY, FIRST_CHECKIN, FIRST_LETTER,
    DAYS_7, DAYS_30, DAYS_100, DAYS_365,
    CAME_BACK, GOAL_DONE, HABIT_10, HABIT_50, WINS_5, WINS_20;

    /** Days without writing before a new entry counts as coming back. */
    static final int BREAK_DAYS = 14;

    /**
     * Local days, each list oldest first. {@code writingDays} holds a day once; the others one item per action.
     * A first day is null when it never happened.
     */
    public record Activity(List<LocalDate> writingDays, LocalDate firstCheckin, LocalDate firstLetter,
                           LocalDate firstGoalDone, List<LocalDate> habitCompletions, List<LocalDate> wins) {}

    /** What was earned and the day each threshold was reached. */
    public static Map<Achievement, LocalDate> earned(Activity activity) {
        var result = new EnumMap<Achievement, LocalDate>(Achievement.class);
        reach(result, FIRST_ENTRY, activity.writingDays(), 1);
        put(result, FIRST_CHECKIN, activity.firstCheckin());
        put(result, FIRST_LETTER, activity.firstLetter());
        reach(result, DAYS_7, activity.writingDays(), 7);
        reach(result, DAYS_30, activity.writingDays(), 30);
        reach(result, DAYS_100, activity.writingDays(), 100);
        reach(result, DAYS_365, activity.writingDays(), 365);
        put(result, CAME_BACK, cameBack(activity.writingDays()));
        put(result, GOAL_DONE, activity.firstGoalDone());
        reach(result, HABIT_10, activity.habitCompletions(), 10);
        reach(result, HABIT_50, activity.habitCompletions(), 50);
        reach(result, WINS_5, activity.wins(), 5);
        reach(result, WINS_20, activity.wins(), 20);
        return result;
    }

    private static LocalDate cameBack(List<LocalDate> days) {
        for (int i = 1; i < days.size(); i++)
            if (ChronoUnit.DAYS.between(days.get(i - 1), days.get(i)) > BREAK_DAYS) return days.get(i);
        return null;
    }

    private static void reach(Map<Achievement, LocalDate> result, Achievement achievement, List<LocalDate> days, int count) {
        if (days.size() >= count) result.put(achievement, days.get(count - 1));
    }

    private static void put(Map<Achievement, LocalDate> result, Achievement achievement, LocalDate day) {
        if (day != null) result.put(achievement, day);
    }
}
