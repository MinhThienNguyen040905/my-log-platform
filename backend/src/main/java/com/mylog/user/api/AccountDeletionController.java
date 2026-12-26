package com.mylog.user.api;

import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.user.api.request.RequestDeletionRequest;
import com.mylog.user.api.response.DeletionResponse;
import com.mylog.user.application.AccountDeletionService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/account-deletion-requests")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AccountDeletionController {
    private final AccountDeletionService deletion;
    private final CurrentUserProvider current;

    public AccountDeletionController(AccountDeletionService deletion, CurrentUserProvider current) {
        this.deletion = deletion; this.current = current;
    }

    /** Closes the account now and deletes it in seven days; signing in again before that cancels it. */
    @PostMapping
    public ResponseEntity<DeletionResponse> request(@AuthenticationPrincipal Jwt jwt,
                                                    @Valid @RequestBody RequestDeletionRequest request) {
        return ResponseEntity.accepted().body(DeletionResponse.from(deletion.request(
                current.requireCurrent().userId(), UserController.sessionId(jwt), request.password())));
    }
}
