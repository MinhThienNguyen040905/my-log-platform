package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.AchievementsView;

import java.time.LocalDate;

public record AchievementResponse(String code, LocalDate earnedOn) {
    public static AchievementResponse from(AchievementsView.Item item) {
        return new AchievementResponse(item.code(), item.earnedOn());
    }
}
