package com.mylog.safety.application;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.time.Clock;

@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public final class SafetyScreeningService implements SafetyScreeningUseCase {
    static final String RULE_VERSION = SafetyPhraseRules.VERSION;
    private static final String POLICY_VERSION = "m2-fail-safe-v1";
    private final RiskClassifier classifier;
    private final SafetyPolicyGate policyGate;
    private final Clock clock;

    public SafetyScreeningService(RiskClassifier classifier, SafetyPolicyGate policyGate, Clock clock) {
        this.classifier = classifier;
        this.policyGate = policyGate;
        this.clock = clock;
    }

    @Override public SafetyDecision screen(String plainText) {
        Optional<RiskLevel> matched = SafetyPhraseRules.match(plainText);
        if (matched.isPresent()) return ruleDecision(matched.get());
        try {
            Optional<RiskClassifier.Classification> classified = classifier.classify(plainText);
            if (classified.isEmpty()) return failSafe();
            RiskClassifier.Classification result = classified.get();
            if (result.level() == null || result.confidence() == null || result.confidence().signum() < 0
                    || result.confidence().compareTo(java.math.BigDecimal.ONE) > 0) return failSafe();
            if (result.level() == RiskLevel.HIGH || result.level() == RiskLevel.CRITICAL)
                return new SafetyDecision(result.level(), "SAFETY_FLOW", RULE_VERSION, result.provider(),
                        result.version(), POLICY_VERSION, result.confidence(), null);
            Optional<String> approved = policyGate.approvedPolicy(RULE_VERSION, result.provider(),
                    result.version(), result.confidence(), clock.instant());
            if (approved.isEmpty()) return failSafe();
            String decision = switch (result.level()) {
                case MODERATE -> "CONSTRAIN";
                case NORMAL, LOW -> "ALLOW";
                case UNKNOWN -> "FAIL_SAFE";
                case HIGH, CRITICAL -> throw new IllegalStateException("Handled before policy lookup");
            };
            return new SafetyDecision(result.level(), decision, RULE_VERSION, result.provider(), result.version(),
                    approved.get(), result.confidence(), null);
        } catch (RuntimeException ignored) {
            return failSafe();
        }
    }

    private static SafetyDecision ruleDecision(RiskLevel level) {
        return new SafetyDecision(level, "SAFETY_FLOW", RULE_VERSION, null, null, POLICY_VERSION, null, null);
    }

    private static SafetyDecision failSafe() {
        return new SafetyDecision(RiskLevel.UNKNOWN, "FAIL_SAFE", RULE_VERSION, null, null, POLICY_VERSION, null, null);
    }
}
