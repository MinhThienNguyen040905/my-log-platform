package com.mylog.keepsake.application.query;

import java.time.LocalDate;
import java.util.List;

/** Earned achievements only; there is deliberately no field for what is missing or how far away it is. */
public record AchievementsView(List<Item> earned, List<String> newlyEarned, Summary summary) {
    public record Item(String code, LocalDate earnedOn) {}
    public record Summary(LocalDate firstEntryOn, int writingDays, int habitCompletions, int wins) {}
}
