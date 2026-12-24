package com.mylog.safety.api;

import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.safety.api.request.ConfirmSafetyReviewRequest;
import com.mylog.safety.api.request.CreateSafetyResourceRequest;
import com.mylog.safety.api.request.RetireSafetyResourceRequest;
import com.mylog.safety.api.request.UpdateSafetyResourceRequest;
import com.mylog.safety.api.response.AdminSafetyResourceResponse;
import com.mylog.safety.api.response.AdminSafetyResourcesResponse;
import com.mylog.safety.application.AdminSafetyResourceService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/safety/resources")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAuthority('safety:manage')")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminSafetyResourceController {
    private final AdminSafetyResourceService resources;
    private final CurrentUserProvider current;

    public AdminSafetyResourceController(AdminSafetyResourceService resources, CurrentUserProvider current) {
        this.resources = resources; this.current = current;
    }

    @GetMapping
    public AdminSafetyResourcesResponse list(@RequestParam(required = false) String status) {
        return new AdminSafetyResourcesResponse(
                resources.list(status).stream().map(AdminSafetyResourceResponse::from).toList());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AdminSafetyResourceResponse create(@Valid @RequestBody CreateSafetyResourceRequest request) {
        return AdminSafetyResourceResponse.from(resources.create(user(), request.content(), request.replacesId()));
    }

    @PatchMapping("/{id}")
    public AdminSafetyResourceResponse update(@PathVariable UUID id,
                                              @Valid @RequestBody UpdateSafetyResourceRequest request) {
        return AdminSafetyResourceResponse.from(resources.update(id, request.content()));
    }

    @PostMapping("/{id}:approve")
    public AdminSafetyResourceResponse approve(@PathVariable UUID id,
                                               @Valid @RequestBody ConfirmSafetyReviewRequest request) {
        return AdminSafetyResourceResponse.from(resources.approve(user(), id, request.reviewConfirmed()));
    }

    @PostMapping("/{id}:verify")
    public AdminSafetyResourceResponse verify(@PathVariable UUID id,
                                              @Valid @RequestBody ConfirmSafetyReviewRequest request) {
        return AdminSafetyResourceResponse.from(resources.verify(user(), id, request.reviewConfirmed()));
    }

    @PostMapping("/{id}:retire")
    public AdminSafetyResourceResponse retire(@PathVariable UUID id,
                                              @Valid @RequestBody RetireSafetyResourceRequest request) {
        return AdminSafetyResourceResponse.from(resources.retire(user(), id, request.reasonCode()));
    }

    private UUID user() { return current.requireCurrent().userId(); }
}
