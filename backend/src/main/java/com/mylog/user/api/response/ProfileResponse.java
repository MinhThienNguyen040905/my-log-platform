package com.mylog.user.api.response;

import com.mylog.user.application.query.ProfileView;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ProfileResponse(UUID userId, String displayName, String penName, List<String> onboardingGoals,
                              String timezone, String locale, Instant onboardingCompletedAt, long version,
                              boolean isAdmin, List<String> adminPermissions, boolean canChangePassword,
                              String mascot, String email, String avatarUrl, String plan, Instant planExpiresAt) {
    /**
     * {@code email} is the account's own address, decrypted for its owner; null when not available.
     * {@code plan} is the plan in force (FREE/PRO); {@code planExpiresAt} is set only while Pro has an end date (UC-30).
     */
    public static ProfileResponse from(ProfileView view, boolean isAdmin, List<String> adminPermissions,
                                       boolean canChangePassword, String email, String plan, Instant planExpiresAt) {
        return new ProfileResponse(view.userId(), view.displayName(), view.penName(), view.onboardingGoals(),
                view.timezone(), view.locale(), view.onboardingCompletedAt(), view.version(), isAdmin,
                adminPermissions, canChangePassword, view.mascot(), email, view.avatarUrl(), plan, planExpiresAt);
    }
}
