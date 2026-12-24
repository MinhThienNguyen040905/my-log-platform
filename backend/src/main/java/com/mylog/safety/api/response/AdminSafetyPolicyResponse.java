package com.mylog.safety.api.response;

import com.mylog.safety.application.AdminSafetyPolicyStore.Policy;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record AdminSafetyPolicyResponse(UUID id, String version, String status, String ruleVersion,
                                        String classifierProvider, String classifierVersion, BigDecimal minConfidence,
                                        String evaluationRef, Instant approvedAt, Instant retiredAt, Instant createdAt) {
    public static AdminSafetyPolicyResponse from(Policy p) {
        return new AdminSafetyPolicyResponse(p.id(), p.version(), p.status(), p.ruleVersion(), p.classifierProvider(),
                p.classifierVersion(), p.minConfidence(), p.evaluationRef(), p.approvedAt(), p.retiredAt(), p.createdAt());
    }
}
