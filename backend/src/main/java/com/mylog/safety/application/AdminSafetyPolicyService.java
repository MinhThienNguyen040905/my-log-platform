package com.mylog.safety.application;

import com.mylog.identity.application.RateLimitService;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.platform.id.IdGenerator;
import com.mylog.platform.web.ConflictException;
import com.mylog.platform.web.InvalidRequestException;
import com.mylog.platform.web.ResourceNotFoundException;
import com.mylog.safety.application.AdminSafetyPolicyStore.Policy;
import com.mylog.safety.application.query.AdminSafetyResourceView;
import com.mylog.safety.application.query.ClassifierCheck;
import com.mylog.safety.application.query.ClassifierCheck.State;
import com.mylog.safety.application.query.SafetyStatusView;
import com.mylog.safety.application.query.SafetyStatusView.PolicyState;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

/**
 * Safety policies as the admin manages them (UC-28). A policy names the rules and the classifier that were running
 * when it was drafted, and is approved only while both still run. The classifier is never called in a transaction.
 */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminSafetyPolicyService {
    /** The only text ever sent by a check: made up and neutral. */
    private static final String SAMPLE = "Hôm nay trời mát, tôi đi dạo rồi về nấu cơm.";
    private static final int CHECKS_PER_HOUR = 10;
    private static final String RETIRED_ACTION = "SAFETY_POLICY_RETIRED";

    private final AdminSafetyPolicyStore store;
    private final AdminSafetyResourceService resources;
    private final RiskClassifier classifier;
    private final RateLimitService rateLimits;
    private final SensitiveDataCipher cipher;
    private final TransactionTemplate tx;
    private final IdGenerator ids;
    private final Clock clock;

    public AdminSafetyPolicyService(AdminSafetyPolicyStore store, AdminSafetyResourceService resources,
                                    RiskClassifier classifier, RateLimitService rateLimits, SensitiveDataCipher cipher,
                                    TransactionTemplate tx, IdGenerator ids, Clock clock) {
        this.store = store; this.resources = resources; this.classifier = classifier; this.rateLimits = rateLimits;
        this.cipher = cipher; this.tx = tx; this.ids = ids; this.clock = clock;
    }

    @Transactional(readOnly = true)
    public SafetyStatusView status() {
        Instant now = clock.instant();
        var approved = resources.list("APPROVED");
        Policy active = store.list().stream().filter(p -> "APPROVED".equals(p.status())).findFirst().orElse(null);
        return new SafetyStatusView(SafetyScreeningService.RULE_VERSION, active, state(active), store.waitingEntries(),
                approved.stream().filter(AdminSafetyResourceView::visible).count(),
                approved.stream().filter(r -> r.verifyDueAt() == null || !r.verifyDueAt().isAfter(now)).count());
    }

    private static PolicyState state(Policy active) {
        if (active == null) return PolicyState.NONE;
        if (!active.approverKnown()) return PolicyState.APPROVER_MISSING;
        if (!SafetyScreeningService.RULE_VERSION.equals(active.ruleVersion())) return PolicyState.RULE_MISMATCH;
        return active.inForce() ? PolicyState.ACTIVE : PolicyState.NONE;
    }

    @Transactional(readOnly = true)
    public List<Policy> list() { return store.list(); }

    public ClassifierCheck check(UUID actor) {
        rateLimits.require(cipher.lookupHash("safety-classifier-check:" + actor), clock.instant(), CHECKS_PER_HOUR, 3600);
        return check();
    }

    public Policy create(UUID actor, BigDecimal minConfidence, String evaluationRef) {
        String evaluation = evaluationRef == null ? "" : evaluationRef.strip();
        // Five decimals, as safety_events keeps a confidence: a finer threshold could change its mind on re-reading.
        if (minConfidence == null || minConfidence.signum() <= 0 || minConfidence.compareTo(BigDecimal.ONE) > 0
                || minConfidence.stripTrailingZeros().scale() > 5 || evaluation.isEmpty() || evaluation.length() > 500)
            throw new InvalidRequestException();
        ClassifierCheck running = requireReady();
        Instant now = clock.instant();
        UUID id = ids.next();
        String version = "policy-" + DateTimeFormatter.BASIC_ISO_DATE.format(LocalDate.ofInstant(now, ZoneOffset.UTC))
                + "-" + id.toString().substring(28);
        var draft = new Policy(id, version, "DRAFT", SafetyScreeningService.RULE_VERSION, running.provider(),
                running.version(), minConfidence, evaluation, null, null, now, false, false);
        tx.executeWithoutResult(s -> store.add(draft, actor));
        return draft;
    }

    /** In force at once; the policy it replaces is retired in the same transaction. */
    public Policy approve(UUID actor, UUID id, boolean reviewConfirmed) {
        if (!reviewConfirmed) throw new InvalidRequestException();
        requireDraft(tx.execute(s -> store.find(id)).orElseThrow(AdminSafetyPolicyService::notFound));
        ClassifierCheck running = requireReady();
        return tx.execute(s -> {
            List<Policy> open = store.lockOpen();
            Policy draft = requireDraft(open.stream().filter(p -> p.id().equals(id)).findFirst()
                    .orElseGet(() -> store.find(id).orElseThrow(AdminSafetyPolicyService::notFound)));
            if (!SafetyScreeningService.RULE_VERSION.equals(draft.ruleVersion())
                    || !running.provider().equals(draft.classifierProvider())
                    || !running.version().equals(draft.classifierVersion()))
                throw new ConflictException("Luật hoặc classifier đang chạy đã khác với bản nháp. Hãy tạo bản nháp mới.");
            if (resources.list("APPROVED").stream().noneMatch(AdminSafetyResourceView::visible))
                throw new ConflictException("Cần có ít nhất một nguồn hỗ trợ đang hiện cho người dùng trước khi duyệt policy.");
            Instant now = clock.instant();
            open.stream().filter(p -> "APPROVED".equals(p.status())).forEach(old -> {
                store.retire(old.id(), now);
                store.audit(actor, RETIRED_ACTION, old.id(), "SUPERSEDED", now);
            });
            store.approve(id, actor, now);
            store.audit(actor, "SAFETY_POLICY_APPROVED", id, "REVIEW_CONFIRMED", now);
            return store.find(id).orElseThrow();
        });
    }

    /** The emergency stop, so it depends on nothing else; also cancels a draft. */
    @Transactional
    public Policy retire(UUID actor, UUID id, String reasonCode) {
        if (reasonCode == null || !reasonCode.matches("[A-Z0-9_]{3,60}")) throw new InvalidRequestException();
        store.lockOpen();
        Policy policy = store.find(id).orElseThrow(AdminSafetyPolicyService::notFound);
        if ("RETIRED".equals(policy.status())) throw new ConflictException("Policy này đã được rút.");
        Instant now = clock.instant();
        store.retire(id, now);
        store.audit(actor, RETIRED_ACTION, id, reasonCode, now);
        return store.find(id).orElseThrow();
    }

    private ClassifierCheck check() {
        if (!classifier.configured()) return new ClassifierCheck(State.NOT_CONFIGURED, null, null);
        return classifier.classify(SAMPLE).map(answer -> new ClassifierCheck(
                        RiskClassifier.INTERNAL_PROVIDER.equals(answer.provider()) ? State.READY : State.NOT_ALLOWED,
                        answer.provider(), answer.version()))
                .orElseGet(() -> new ClassifierCheck(State.UNAVAILABLE, null, null));
    }
    private ClassifierCheck requireReady() {
        ClassifierCheck running = check();
        return switch (running.state()) {
            case READY -> running;
            case NOT_CONFIGURED -> throw new ConflictException("Classifier chưa được cấu hình.");
            case UNAVAILABLE -> throw new ConflictException("Classifier không phản hồi. Hãy thử lại sau.");
            case NOT_ALLOWED -> throw new ConflictException("Classifier đang chạy là bản giả lập, không duyệt policy được.");
        };
    }
    private static Policy requireDraft(Policy policy) {
        if (!"DRAFT".equals(policy.status())) throw new ConflictException("Policy này không còn là bản nháp.");
        return policy;
    }
    private static ResourceNotFoundException notFound() { return new ResourceNotFoundException("Policy không tồn tại."); }
}
