package com.mylog.user.api;

import com.mylog.identity.application.AdminMfaService;
import com.mylog.identity.application.IdentityService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.user.application.AdminAccess;
import com.mylog.user.application.UserProfileUseCase;
import com.mylog.user.application.query.ProfileView;
import com.mylog.user.api.request.ConsentDecisionRequest;
import com.mylog.user.api.request.ResetDataRequest;
import com.mylog.user.application.AccountDeletionService;
import com.mylog.user.application.DataResetService;
import com.mylog.user.api.request.UpdateProfileRequest;
import com.mylog.user.api.response.ConsentResponse;
import com.mylog.user.api.response.ProfileResponse;
import com.mylog.user.api.response.SessionResponse;
import com.mylog.user.api.request.ChangePasswordRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;
import com.mylog.user.application.AvatarImageProcessor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/me")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class UserController {
    private final UserProfileUseCase profiles;
    private final IdentityService identity;
    private final CurrentUserProvider current;
    private final DataResetService dataReset;
    private final AdminMfaService adminMfa;
    private final AccountDeletionService accountDeletion;
    public UserController(UserProfileUseCase profiles, IdentityService identity, CurrentUserProvider current,
                          DataResetService dataReset, AdminMfaService adminMfa,
                          AccountDeletionService accountDeletion) {
        this.profiles = profiles; this.identity = identity; this.current = current; this.dataReset = dataReset;
        this.adminMfa = adminMfa; this.accountDeletion = accountDeletion;
    }

    @GetMapping
    public ResponseEntity<ProfileResponse> me() { return etag(profiles.get(user())); }

    @PutMapping(value = "/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ProfileResponse> uploadAvatar(@RequestParam("file") MultipartFile file,
                                                       @RequestHeader("If-Match") String ifMatch) {
        UUID userId = user();
        long expectedVersion = version(ifMatch);
        if (file.isEmpty() || file.getSize() > AvatarImageProcessor.MAX_INPUT_BYTES)
            throw new InvalidRequestException("Chọn ảnh JPEG hoặc PNG không quá 5 MB.");
        identity.checkWriteQuota(userId, "profile-avatar", 10, 3600);
        try { return etag(profiles.updateAvatar(userId, file.getBytes(), file.getContentType(), expectedVersion)); }
        catch (java.io.IOException exception) { throw new InvalidRequestException("Không thể đọc ảnh đại diện."); }
    }

    @DeleteMapping("/avatar")
    public ResponseEntity<ProfileResponse> deleteAvatar(@RequestHeader("If-Match") String ifMatch) {
        UUID userId = user();
        long expectedVersion = version(ifMatch);
        identity.checkWriteQuota(userId, "profile-avatar", 10, 3600);
        return etag(profiles.updateAvatar(userId, null, null, expectedVersion));
    }

    @PatchMapping
    public ResponseEntity<ProfileResponse> update(@Valid @RequestBody UpdateProfileRequest request,
                                                                  @RequestHeader("If-Match") String ifMatch) {
        return etag(profiles.update(user(), request.displayName(), request.penName(), request.onboardingGoals(), request.timezone(),
                request.locale(), request.mascot(), request.theme(), version(ifMatch)));
    }

    @PostMapping("/onboarding:complete")
    public ResponseEntity<ProfileResponse> complete(@RequestHeader("If-Match") String ifMatch) {
        return etag(profiles.completeOnboarding(user(), version(ifMatch)));
    }

    @GetMapping("/consents")
    public List<ConsentResponse> consents() {
        return profiles.consents(user()).stream().map(ConsentResponse::from).toList();
    }

    @PutMapping("/consents/{type}")
    public ResponseEntity<Void> consent(@PathVariable String type, @Valid @RequestBody ConsentDecisionRequest request) {
        profiles.decideConsent(user(), type, request.documentVersion(), request.granted());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/sessions")
    public List<SessionResponse> sessions(@AuthenticationPrincipal Jwt jwt) {
        UUID currentSession = sessionId(jwt);
        return identity.sessions(user()).stream().map(s -> SessionResponse.from(s, currentSession)).toList();
    }

    @DeleteMapping("/sessions/{sessionId}")
    public ResponseEntity<Void> revoke(@PathVariable UUID sessionId) {
        identity.revokeSession(user(), sessionId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping(value = "/sessions", params = "exceptCurrent=true")
    public ResponseEntity<Void> revokeOthers(@AuthenticationPrincipal Jwt jwt) {
        UUID session;
        try { session = UUID.fromString(jwt.getClaimAsString("sid")); }
        catch (RuntimeException e) { throw new InvalidRequestException(); }
        identity.revokeOtherSessions(user(), session);
        return ResponseEntity.noContent().build();
    }

    /** "Start a new journey": deletes the user's journal and everything derived from it, keeping the account. */
    @PostMapping("/data:reset")
    public ResponseEntity<Void> resetData(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ResetDataRequest request) {
        dataReset.reset(user(), sessionId(jwt), request.password());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/password")
    public ResponseEntity<Void> changePassword(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody ChangePasswordRequest request,
            HttpServletRequest http) {
        identity.changePassword(user(), sessionId(jwt), request, http.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    private UUID user() { return current.requireCurrent().userId(); }
    /** Session id from the JWT {@code sid} claim; null when absent or malformed. */
    static UUID sessionId(Jwt jwt) {
        if (jwt == null || !jwt.hasClaim("sid")) return null;
        try { return UUID.fromString(jwt.getClaimAsString("sid")); }
        catch (RuntimeException ignored) { return null; }
    }
    private List<String> adminPermissions() {
        return current.findCurrent().map(u -> AdminAccess.adminPermissions(u.authorities())).orElse(List.of());
    }
    private static long version(String ifMatch) {
        try { return Long.parseLong(ifMatch.replace("\"", "")); }
        catch (NumberFormatException e) { throw new InvalidRequestException(); }
    }
    private ResponseEntity<ProfileResponse> etag(ProfileView p) {
        List<String> permissions = adminPermissions();
        var plan = identity.plan(user());
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        var mfa = adminMfa.access(user(), authentication.getPrincipal() instanceof Jwt jwt ? sessionId(jwt) : null);
        // A locked session holds no permission yet, but its owner still needs the link to /admin to unlock it.
        boolean admin = AdminAccess.canOpenConsole(permissions) || mfa.state() == AdminMfaService.State.SETUP_REQUIRED
                || mfa.state() == AdminMfaService.State.CODE_REQUIRED;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).eTag("\"" + p.version() + "\"").body(ProfileResponse.from(p,
                admin, permissions, identity.hasPassword(user()),
                identity.exportEmail(user()), plan.tier(), plan.expiresAt(),
                mfa.state().name(), mfa.verifiedUntil(), accountDeletion.enabled()));
    }
}
