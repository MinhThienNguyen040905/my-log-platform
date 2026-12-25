package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.AchievementsView;

import java.time.LocalDate;

public record AchievementSummaryResponse(LocalDate firstEntryOn, int writingDays, int habitCompletions, int wins) {
    public static AchievementSummaryResponse from(AchievementsView.Summary summary) {
        return new AchievementSummaryResponse(summary.firstEntryOn(), summary.writingDays(), summary.habitCompletions(),
                summary.wins());
    }
}
