package com.mylog.user.application;

import com.mylog.user.application.query.ConsentView;
import com.mylog.user.application.query.ProfileView;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface UserProfileUseCase {
    void validateRegistrationPreferences(String timezone, String locale);
    void createDefault(UUID userId, String timezone, String locale, String termsVersion,
                       String privacyVersion, Instant now);
    ProfileView get(UUID userId);
    /** Null image removes the avatar; bytes are always validated and normalized by the server. */
    ProfileView updateAvatar(UUID userId, byte[] image, String mime, long expectedVersion);
    ProfileView update(UUID userId, String displayName, String penName, List<String> onboardingGoals, String timezone,
                       String locale, String mascot, String theme, long expectedVersion);
    ProfileView completeOnboarding(UUID userId, long expectedVersion);
    void decideConsent(UUID userId, String type, String documentVersion, boolean granted);
    List<ConsentView> consents(UUID userId);
    boolean isConsentGranted(UUID userId, String type);
}
