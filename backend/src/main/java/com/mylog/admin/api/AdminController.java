package com.mylog.admin.api;

import com.mylog.admin.api.request.AdminActionRequest;
import com.mylog.admin.api.request.ChangePlanRequest;
import com.mylog.admin.api.request.LookupUserRequest;
import com.mylog.admin.api.response.*;
import com.mylog.admin.application.AdminDashboardService;
import com.mylog.admin.application.AdminUsageService;
import com.mylog.admin.application.SystemJobService;
import com.mylog.admin.application.SystemStatusService;
import com.mylog.analysis.application.AdminJobService;
import com.mylog.identity.application.AdminAccountService;
import com.mylog.identity.application.AdminAccountStore;
import com.mylog.identity.application.IdentityService;
import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.platform.web.ResourceNotFoundException;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminController {
    /** Email lookups per admin per hour: enough for support, too few to test a list of addresses. */
    private static final int LOOKUPS_PER_HOUR = 30;
    private final AdminAccountService accounts;
    private final IdentityService identity;
    private final SystemJobService systemJobs;
    private final AdminJobService jobs;
    private final AdminDashboardService dashboard;
    private final AdminUsageService usage;
    private final SystemStatusService status;
    private final CurrentUserProvider current;
    public AdminController(AdminAccountService accounts,IdentityService identity,AdminJobService jobs,
                           SystemJobService systemJobs,
                           AdminDashboardService dashboard,AdminUsageService usage,
                           SystemStatusService status,CurrentUserProvider current) {
        this.accounts=accounts; this.identity=identity; this.jobs=jobs; this.systemJobs=systemJobs; this.dashboard=dashboard;
        this.usage=usage; this.status=status; this.current=current;
    }
    @GetMapping("/users") @PreAuthorize("hasAuthority('users:read-metadata')")
    public AdminUsersResponse users(@RequestParam(required=false) UUID cursor,@RequestParam(defaultValue="20") int limit) {
        var list=accounts.list(cursor,limit); return new AdminUsersResponse(list.stream().map(this::userResponse).toList(),
                list.size()==limit ? list.getLast().id() : null);
    }
    @GetMapping("/users/{userId}/metadata") @PreAuthorize("hasAuthority('users:read-metadata')")
    public AdminUserResponse metadata(@PathVariable UUID userId) { return userResponse(accounts.get(userId)); }
    @PostMapping("/users:lookup") @PreAuthorize("hasAuthority('users:read-metadata')")
    public AdminUserResponse lookup(@Valid @RequestBody LookupUserRequest r) {
        identity.checkWriteQuota(user(),"admin-user-lookup",LOOKUPS_PER_HOUR,3600);
        return userResponse(accounts.lookup(user(),r.email())
                .orElseThrow(() -> new ResourceNotFoundException("Không có tài khoản nào dùng email này.")));
    }
    @GetMapping("/users/{userId}/actions") @PreAuthorize("hasAuthority('audit:read')")
    public AdminActionsResponse actions(@PathVariable UUID userId,@RequestParam(required=false) UUID cursor,
                                        @RequestParam(defaultValue="20") int limit) {
        var list=accounts.history(userId,cursor,limit);
        return new AdminActionsResponse(list.stream().map(AdminActionResponse::from).toList(),
                list.size()==limit ? list.getLast().id() : null);
    }
    @PostMapping("/users/{userId}:suspend") @PreAuthorize("hasAuthority('users:suspend')")
    public AdminUserResponse suspend(@PathVariable UUID userId,@Valid @RequestBody AdminActionRequest r) {
        return userResponse(accounts.suspend(user(),userId,r.reasonCode()));
    }
    @PostMapping("/users/{userId}:restore") @PreAuthorize("hasAuthority('users:suspend')")
    public AdminUserResponse restore(@PathVariable UUID userId,@Valid @RequestBody AdminActionRequest r) {
        return userResponse(accounts.restore(user(),userId,r.reasonCode()));
    }
    @PutMapping("/users/{userId}/plan") @PreAuthorize("hasAuthority('users:manage-plan')")
    public AdminUserResponse changePlan(@PathVariable UUID userId,@Valid @RequestBody ChangePlanRequest r) {
        return userResponse(accounts.changePlan(user(),userId,r.plan(),r.expiresAt(),r.reasonCode()));
    }
    @GetMapping("/ai-jobs") @PreAuthorize("hasAuthority('jobs:read')")
    public AdminJobsResponse jobs(@RequestParam(required=false) UUID cursor,@RequestParam(defaultValue="20") int limit) {
        var list=jobs.list(cursor,limit); return new AdminJobsResponse(list.stream().map(AdminJobResponse::from).toList(),
                list.size()==limit ? list.getLast().id() : null);
    }
    @PostMapping("/ai-jobs/{jobId}:retry") @PreAuthorize("hasAuthority('jobs:retry')")
    public ResponseEntity<Void> retry(@PathVariable UUID jobId) {
        jobs.retry(user(),jobId); return ResponseEntity.accepted().build();
    }
    @GetMapping("/system-jobs") @PreAuthorize("hasAuthority('jobs:read')")
    public SystemJobsResponse systemJobs(@RequestParam(required=false) String type,@RequestParam(required=false) String state,
                                         @RequestParam(required=false) UUID cursor,@RequestParam(defaultValue="20") int limit) {
        var list=systemJobs.list(type,state,cursor,limit);
        return new SystemJobsResponse(list,list.size()==limit ? list.getLast().id() : null);
    }
    @GetMapping("/system-jobs/summary") @PreAuthorize("hasAuthority('jobs:read')")
    public SystemJobsSummaryResponse systemJobsSummary() { return new SystemJobsSummaryResponse(systemJobs.attention()); }
    @GetMapping("/dashboard") @PreAuthorize("hasAuthority('admin:dashboard')")
    public AdminDashboardResponse dashboard() { return AdminDashboardResponse.from(dashboard.get()); }
    @GetMapping("/usage") @PreAuthorize("hasAuthority('usage:read')")
    public AdminUsageResponse usage(@RequestParam(defaultValue="7") int days,@RequestParam(defaultValue="cost") String sort) {
        return AdminUsageResponse.from(usage.overview(days,sort));
    }
    @GetMapping("/users/{userId}/usage") @PreAuthorize("hasAuthority('usage:read')")
    public AdminUserUsageResponse userUsage(@PathVariable UUID userId,@RequestParam(defaultValue="7") int days) {
        return AdminUserUsageResponse.from(usage.user(user(),userId,days));
    }
    @GetMapping("/system-status") @PreAuthorize("hasAuthority('admin:dashboard')")
    public SystemStatusResponse systemStatus() { return SystemStatusResponse.from(status.get()); }
    private AdminUserResponse userResponse(AdminAccountStore.Metadata m) {
        return AdminUserResponse.from(m,accounts.effectivePlan(m));
    }
    private UUID user() { return current.requireCurrent().userId(); }
}
