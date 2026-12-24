package com.mylog.safety.api.response;

import com.mylog.safety.application.query.SafetyStatusView;

public record AdminSafetyStatusResponse(String ruleVersion, AdminSafetyPolicyResponse activePolicy, String policyState,
                                        long waitingEntries, long visibleResources, long dueResources) {
    public static AdminSafetyStatusResponse from(SafetyStatusView v) {
        return new AdminSafetyStatusResponse(v.ruleVersion(),
                v.activePolicy() == null ? null : AdminSafetyPolicyResponse.from(v.activePolicy()),
                v.policyState().name(), v.waitingEntries(), v.visibleResources(), v.dueResources());
    }
}
