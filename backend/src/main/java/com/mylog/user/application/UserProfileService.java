package com.mylog.user.application;

import com.mylog.user.application.query.ConsentView;
import com.mylog.user.application.query.ProfileView;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.platform.web.InvalidRequestException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class UserProfileService implements UserProfileUseCase {
    /** {@code THINKING_PATTERNS}: opt-in to reading journal text for thinking patterns; {@code SMALL_WINS}: for small wins. No row means off. */
    private static final Set<String> CONSENT_TYPES = Set.of("TERMS", "PRIVACY", "AI_PROCESSING", "ANALYTICS", "MODEL_TRAINING",
            "THINKING_PATTERNS", "SMALL_WINS");
    private static final Set<String> WELLNESS_GOALS = Set.of("REFLECTION", "SLEEP", "MINDFULNESS", "EXERCISE", "SOCIAL");
    private final UserStore store;
    private final SensitiveDataCipher cipher;
    private final IdGenerator ids;
    private final Clock clock;
    private final ObjectMapper mapper;
    private final AvatarImageProcessor avatarImages;
    private final ProfileAvatarAssetStore avatarAssets;
    private final ProfileAvatarStorage avatarStorage;
    private final TransactionTemplate transactions;

    public UserProfileService(UserStore store, SensitiveDataCipher cipher, IdGenerator ids, Clock clock, ObjectMapper mapper,
                              AvatarImageProcessor avatarImages, ProfileAvatarAssetStore avatarAssets,
                              ProfileAvatarStorage avatarStorage, TransactionTemplate transactions) {
        this.store = store; this.cipher = cipher; this.ids = ids; this.clock = clock; this.mapper = mapper;
        this.avatarImages = avatarImages; this.avatarAssets = avatarAssets;
        this.avatarStorage = avatarStorage; this.transactions = transactions;
    }

    /** {@code mascot}: the Insight-page companion (sprout|cat|coffee|console|off); null or a retired value (palette, book) in older payloads. */
    private record ProfilePayload(String displayName, String penName, List<String> onboardingGoals, String mascot, String avatarUrl, UUID avatarAssetId, String theme) {}

    /** App colours (UC-04). Older payloads have none and read as the default, {@code paper}. */
    static final java.util.Set<String> THEMES = java.util.Set.of("paper", "moss", "night");

    static final java.util.Set<String> MASCOTS = java.util.Set.of("sprout", "cat", "coffee", "console", "off");

    @Override
    public void validateRegistrationPreferences(String timezone, String locale) {
        validTimezone(timezone);
        validLocale(locale);
    }

    @Override @Transactional
    public void createDefault(UUID userId, String timezone, String locale, String termsVersion,
                              String privacyVersion, Instant now) {
        String zone = validTimezone(timezone);
        String language = validLocale(locale);
        store.create(new UserStore.Profile(userId, encrypted(userId, new ProfilePayload("", "", List.of(), null, null, null, null)),
                zone, language, null, 0), now);
        store.addConsent(ids.next(), userId, "TERMS", termsVersion, true, "ONBOARDING", now);
        store.addConsent(ids.next(), userId, "PRIVACY", privacyVersion, true, "ONBOARDING", now);
        for (String optional : List.of("AI_PROCESSING", "ANALYTICS", "MODEL_TRAINING"))
            store.addConsent(ids.next(), userId, optional, "v1", false, "ONBOARDING", now);
    }

    @Override @Transactional(readOnly = true)
    public ProfileView get(UUID userId) { return view(require(userId)); }

    @Override
    public ProfileView updateAvatar(UUID userId, byte[] image, String mime, long expectedVersion) {
        transactions.executeWithoutResult(s -> checkVersion(require(userId), expectedVersion));
        if (image == null) return transactions.execute(s -> replaceAvatar(userId, null, expectedVersion));
        byte[] jpeg = avatarImages.process(image, mime);
        UUID assetId = ids.next();
        String publicId = avatarStorage.publicId(assetId);
        Instant now = clock.instant();
        // Persist before contacting the provider, including uncertain/timeout outcomes.
        transactions.executeWithoutResult(s -> avatarAssets.stage(assetId, userId, publicId, now, now.plusSeconds(3600)));
        boolean uploaded = false;
        try {
            avatarStorage.upload(publicId, jpeg);
            uploaded = true;
            return transactions.execute(s -> replaceAvatar(userId, assetId, expectedVersion));
        } catch (RuntimeException failure) {
            Instant due = clock.instant().plusSeconds(uploaded ? 0 : 3600);
            try { transactions.executeWithoutResult(s -> {
                // A lost commit acknowledgement can mean the new reference is already live.
                // Never retire that asset just because the request observed a database error.
                var saved = store.find(userId);
                if (saved.isPresent() && assetId.equals(decrypted(saved.get()).avatarAssetId())) return;
                avatarAssets.queueDelete(userId, assetId, due);
            }); }
            catch (RuntimeException ignored) { /* Committed staging row remains recoverable. */ }
            throw failure;
        }
    }

    private ProfileView replaceAvatar(UUID userId, UUID assetId, long expectedVersion) {
        UserStore.Profile current = require(userId);
        checkVersion(current, expectedVersion);
        ProfilePayload old = decrypted(current);
        Instant now = clock.instant();
        if (assetId != null && !avatarAssets.activate(userId, assetId, now))
            throw new ConflictException("Avatar upload is no longer available.");
        var payload = new ProfilePayload(old.displayName(), old.penName(), old.onboardingGoals(), old.mascot(), null, assetId, old.theme());
        var next = new UserStore.Profile(userId, encrypted(userId, payload), current.timezone(), current.locale(),
                current.onboardingCompletedAt(), expectedVersion + 1);
        if (!store.update(next, expectedVersion, now)) throw new ConflictException("Profile has changed. Please reload.");
        if (old.avatarAssetId() != null) avatarAssets.queueDelete(userId, old.avatarAssetId(), now);
        return view(next);
    }

    private void checkVersion(UserStore.Profile current, long expected) {
        if (current.version() != expected) throw new ConflictException("Profile has changed. Please reload.");
    }

    /** Worker-only backfill; reads never upload or change the profile version. */
    public void migrateLegacyAvatar(UUID userId) {
        UserStore.Profile current = transactions.execute(s -> require(userId));
        ProfilePayload data = decrypted(current);
        String prefix = "data:image/jpeg;base64,";
        if (data.avatarAssetId() != null || data.avatarUrl() == null || !data.avatarUrl().startsWith(prefix)
                || data.avatarUrl().length() > prefix.length() + 4 * ((AvatarImageProcessor.MAX_OUTPUT_BYTES + 2) / 3)) return;
        byte[] jpeg;
        try { jpeg = java.util.Base64.getDecoder().decode(data.avatarUrl().substring(prefix.length())); }
        catch (IllegalArgumentException invalidLegacyImage) { return; }
        updateAvatar(userId, jpeg, "image/jpeg", current.version());
    }

    @Override @Transactional
    public ProfileView update(UUID userId, String displayName, String penName, List<String> onboardingGoals, String timezone,
                              String locale, String mascot, String theme, long expectedVersion) {
        UserStore.Profile current = require(userId);
        if (current.version() != expectedVersion) throw new ConflictException("Hồ sơ đã được cập nhật ở nơi khác.");
        ProfilePayload old = decrypted(current);
        if (onboardingGoals != null && onboardingGoals.stream().anyMatch(java.util.Objects::isNull))
            throw new InvalidRequestException();
        List<String> goals = onboardingGoals == null ?
                (old.onboardingGoals() == null ? List.of() : old.onboardingGoals()) : List.copyOf(onboardingGoals);
        if (goals.size() > 5 || !WELLNESS_GOALS.containsAll(goals) || new java.util.HashSet<>(goals).size() != goals.size())
            throw new InvalidRequestException();
        if (mascot != null && !MASCOTS.contains(mascot)) throw new InvalidRequestException();
        if (theme != null && !THEMES.contains(theme)) throw new InvalidRequestException();
        var updated = new ProfilePayload(displayName == null ? old.displayName() : displayName.trim(),
                penName == null ? old.penName() : penName.trim(), goals, mascot == null ? old.mascot() : mascot, old.avatarUrl(), old.avatarAssetId(),
                theme == null ? old.theme() : theme);
        if (updated.displayName().length() > 120 || updated.penName().length() > 120)
            throw new InvalidRequestException();
        var next = new UserStore.Profile(userId, encrypted(userId, updated),
                timezone == null ? current.timezone() : validTimezone(timezone),
                locale == null ? current.locale() : validLocale(locale), current.onboardingCompletedAt(), expectedVersion + 1);
        if (!store.update(next, expectedVersion, clock.instant())) throw new ConflictException("Hồ sơ đã được cập nhật ở nơi khác.");
        return view(next);
    }

    @Override @Transactional
    public ProfileView completeOnboarding(UUID userId, long expectedVersion) {
        UserStore.Profile current = require(userId);
        Instant now = clock.instant();
        if (!store.completeOnboarding(userId, expectedVersion, now)) throw new ConflictException("Hồ sơ đã được cập nhật ở nơi khác.");
        return view(new UserStore.Profile(userId, current.payload(), current.timezone(), current.locale(), now, expectedVersion + 1));
    }

    @Override @Transactional
    public void decideConsent(UUID userId, String type, String version, boolean granted) {
        require(userId);
        if (!CONSENT_TYPES.contains(type) || version == null || version.isBlank() || version.length() > 40)
            throw new InvalidRequestException();
        store.addConsent(ids.next(), userId, type, version, granted, "SETTINGS", clock.instant());
    }

    @Override @Transactional(readOnly = true)
    public List<ConsentView> consents(UUID userId) {
        require(userId);
        return store.latestConsents(userId).stream().map(c -> new ConsentView(c.type(), c.documentVersion(), c.granted(), c.decidedAt())).toList();
    }

    @Override @Transactional(readOnly = true)
    public boolean isConsentGranted(UUID userId, String type) {
        return consents(userId).stream().anyMatch(c -> c.type().equals(type) && c.granted());
    }

    private UserStore.Profile require(UUID userId) {
        return store.find(userId).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hồ sơ."));
    }
    private ProfileView view(UserStore.Profile profile) {
        ProfilePayload data = decrypted(profile);
        return new ProfileView(profile.userId(), data.displayName(), data.penName(), data.onboardingGoals(), profile.timezone(),
                profile.locale(), profile.onboardingCompletedAt(), profile.version(),
                data.mascot() != null && MASCOTS.contains(data.mascot()) ? data.mascot() : "sprout", data.avatarAssetId() == null ? data.avatarUrl() : avatarAssets
                        .findOwnedActive(profile.userId(), data.avatarAssetId())
                        .map(asset -> avatarStorage.signedUrl(asset.publicId())).orElse(null),
                data.theme() != null && THEMES.contains(data.theme()) ? data.theme() : "paper");
    }
    private SensitiveDataCipher.Encrypted encrypted(UUID userId, ProfilePayload payload) {
        return cipher.encrypt("user_profiles.profile", userId, userId, mapper.writeValueAsString(payload));
    }
    private ProfilePayload decrypted(UserStore.Profile profile) {
        return mapper.readValue(cipher.decrypt("user_profiles.profile", profile.userId(), profile.userId(), profile.payload()), ProfilePayload.class);
    }
    private static String validTimezone(String value) {
        try { return ZoneId.of(value).getId(); }
        catch (RuntimeException e) { throw new InvalidRequestException(); }
    }
    private static String validLocale(String value) {
        if (value == null || !value.matches("[a-z]{2}(-[A-Z]{2})?")) throw new InvalidRequestException();
        return Locale.forLanguageTag(value).toLanguageTag();
    }
}
