package com.mylog.safety.application;

import java.math.BigDecimal;
import java.util.Optional;

public interface RiskClassifier {
    /** Provider name of the project's own classifier, the only one a policy may be approved for. */
    String INTERNAL_PROVIDER = "MYLOG_INTERNAL";

    Optional<Classification> classify(String plainText);

    /** False when no classifier is set up at all, as opposed to one that does not answer. */
    default boolean configured() { return true; }

    record Classification(String provider, String version, RiskLevel level, BigDecimal confidence) {}
}
