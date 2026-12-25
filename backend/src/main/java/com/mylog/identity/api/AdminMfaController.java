package com.mylog.identity.api;

import com.mylog.identity.api.request.AdminMfaCodeRequest;
import com.mylog.identity.api.request.AdminMfaSetupRequest;
import com.mylog.identity.api.request.AdminMfaVerifyRequest;
import com.mylog.identity.api.response.AdminMfaRecoveryCodesResponse;
import com.mylog.identity.api.response.AdminMfaSetupResponse;
import com.mylog.identity.api.response.AdminMfaVerifyResponse;
import com.mylog.identity.application.AdminMfaService;
import com.mylog.platform.security.CurrentUserProvider;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Second factor of the signed-in administrator (spec 14-admin UC-32). */
@RestController
@RequestMapping("/api/v1/me")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class AdminMfaController {
    private final AdminMfaService mfa;
    private final CurrentUserProvider current;

    AdminMfaController(AdminMfaService mfa, CurrentUserProvider current) { this.mfa = mfa; this.current = current; }

    @PostMapping("/admin-mfa/setup")
    ResponseEntity<AdminMfaSetupResponse> setup(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AdminMfaSetupRequest request) {
        var setup = mfa.setup(user(), session(jwt), request.password(), request.code());
        return noStore(new AdminMfaSetupResponse(setup.secret(), setup.otpauthUri()));
    }

    @PostMapping("/admin-mfa/setup:confirm")
    ResponseEntity<AdminMfaRecoveryCodesResponse> confirm(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AdminMfaCodeRequest request) {
        return noStore(new AdminMfaRecoveryCodesResponse(mfa.confirmSetup(user(), session(jwt), request.code())));
    }

    @PostMapping("/admin-mfa:verify")
    ResponseEntity<AdminMfaVerifyResponse> verify(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AdminMfaVerifyRequest request) {
        var result = mfa.verify(user(), session(jwt), request.code(), request.recoveryCode());
        return noStore(new AdminMfaVerifyResponse(result.verifiedUntil(), result.recoveryCodesLeft()));
    }

    @PostMapping("/admin-mfa/recovery-codes:regenerate")
    ResponseEntity<AdminMfaRecoveryCodesResponse> regenerate(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AdminMfaCodeRequest request) {
        return noStore(new AdminMfaRecoveryCodesResponse(mfa.regenerateRecoveryCodes(user(), session(jwt), request.code())));
    }

    private UUID user() { return current.requireCurrent().userId(); }

    private static UUID session(Jwt jwt) {
        try { return UUID.fromString(jwt.getClaimAsString("sid")); }
        catch (RuntimeException e) { return null; }
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
