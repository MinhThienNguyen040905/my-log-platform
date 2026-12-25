package com.mylog.keepsake.api.response;

import com.mylog.keepsake.application.query.AchievementsView;

import java.util.List;

public record AchievementsResponse(List<AchievementResponse> earned, List<String> newlyEarned,
                                   AchievementSummaryResponse summary) {
    public static AchievementsResponse from(AchievementsView view) {
        return new AchievementsResponse(view.earned().stream().map(AchievementResponse::from).toList(),
                view.newlyEarned(), AchievementSummaryResponse.from(view.summary()));
    }
}
