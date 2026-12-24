package com.mylog.safety.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AdminSafetyPolicyStore {
    /** Newest first. */
    List<Policy> list();
    Optional<Policy> find(UUID id);
    /** Every draft and approved policy, locked until the transaction ends, so that approvals run one at a time. */
    List<Policy> lockOpen();
    void add(Policy policy, UUID createdBy);
    void approve(UUID id, UUID approvedBy, Instant now);
    void retire(UUID id, Instant now);
    /** Entries held back until they can be screened again. */
    long waitingEntries();
    void audit(UUID actor, String action, UUID policyId, String reasonCode, Instant now);

    /**
     * {@code inForce}: allows ordinary analysis and its period includes now; {@code approverKnown}: the approver's
     * account still exists. The policy gate needs both.
     */
    record Policy(UUID id, String version, String status, String ruleVersion, String classifierProvider,
                  String classifierVersion, BigDecimal minConfidence, String evaluationRef, Instant approvedAt,
                  Instant retiredAt, Instant createdAt, boolean approverKnown, boolean inForce) {}
}
