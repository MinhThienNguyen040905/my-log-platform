package com.mylog.safety.api;

import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.safety.api.request.ConfirmSafetyReviewRequest;
import com.mylog.safety.api.request.CreateSafetyPolicyRequest;
import com.mylog.safety.api.request.RetireSafetyContentRequest;
import com.mylog.safety.api.response.AdminSafetyPoliciesResponse;
import com.mylog.safety.api.response.AdminSafetyPolicyResponse;
import com.mylog.safety.api.response.AdminSafetyStatusResponse;
import com.mylog.safety.api.response.ClassifierCheckResponse;
import com.mylog.safety.application.AdminSafetyPolicyService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/safety")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAuthority('safety:manage')")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminSafetyPolicyController {
    private final AdminSafetyPolicyService policies;
    private final CurrentUserProvider current;

    public AdminSafetyPolicyController(AdminSafetyPolicyService policies, CurrentUserProvider current) {
        this.policies = policies; this.current = current;
    }

    @GetMapping("/status")
    public AdminSafetyStatusResponse status() { return AdminSafetyStatusResponse.from(policies.status()); }

    @PostMapping("/classifier:check")
    public ClassifierCheckResponse check() { return ClassifierCheckResponse.from(policies.check(user())); }

    @GetMapping("/policies")
    public AdminSafetyPoliciesResponse list() {
        return new AdminSafetyPoliciesResponse(policies.list().stream().map(AdminSafetyPolicyResponse::from).toList());
    }

    @PostMapping("/policies")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminSafetyPolicyResponse create(@Valid @RequestBody CreateSafetyPolicyRequest request) {
        return AdminSafetyPolicyResponse.from(policies.create(user(), request.minConfidence(), request.evaluationRef()));
    }

    @PostMapping("/policies/{id}:approve")
    public AdminSafetyPolicyResponse approve(@PathVariable UUID id,
                                             @Valid @RequestBody ConfirmSafetyReviewRequest request) {
        return AdminSafetyPolicyResponse.from(policies.approve(user(), id, request.reviewConfirmed()));
    }

    @PostMapping("/policies/{id}:retire")
    public AdminSafetyPolicyResponse retire(@PathVariable UUID id,
                                            @Valid @RequestBody RetireSafetyContentRequest request) {
        return AdminSafetyPolicyResponse.from(policies.retire(user(), id, request.reasonCode()));
    }

    private UUID user() { return current.requireCurrent().userId(); }
}
