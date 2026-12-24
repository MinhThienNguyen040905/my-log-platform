package com.mylog.safety.application.query;

import com.mylog.safety.application.AdminSafetyPolicyStore.Policy;

/** What the database says; the running classifier is asked only on demand. */
public record SafetyStatusView(String ruleVersion, Policy activePolicy, PolicyState policyState, long waitingEntries,
                               long visibleResources, long dueResources) {
    public enum PolicyState { NONE, ACTIVE, RULE_MISMATCH, APPROVER_MISSING }
}
