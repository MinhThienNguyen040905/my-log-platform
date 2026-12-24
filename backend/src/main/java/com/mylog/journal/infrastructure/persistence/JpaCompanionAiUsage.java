package com.mylog.journal.infrastructure.persistence;

import com.mylog.journal.application.CompanionAiUsage;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.UUID;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaCompanionAiUsage implements CompanionAiUsage {
    private final EntityManager em;
    private final IdGenerator ids;
    private final Clock clock;
    private final BigDecimal inputPrice;
    private final BigDecimal outputPrice;

    JpaCompanionAiUsage(EntityManager em, IdGenerator ids, Clock clock,
                        @Value("${mylog.ai.input-usd-per-million:0}") BigDecimal inputPrice,
                        @Value("${mylog.ai.output-usd-per-million:0}") BigDecimal outputPrice) {
        this.em = em; this.ids = ids; this.clock = clock; this.inputPrice = inputPrice; this.outputPrice = outputPrice;
    }

    @Override @Transactional
    public void record(UUID userId, String model, int inputTokens, int outputTokens, long latencyMs, boolean succeeded) {
        BigDecimal cost = inputPrice.multiply(BigDecimal.valueOf(inputTokens))
                .add(outputPrice.multiply(BigDecimal.valueOf(outputTokens))).divide(BigDecimal.valueOf(1_000_000), 6, RoundingMode.HALF_UP);
        em.createNativeQuery("""
                INSERT INTO ai_usage_records(id, user_id, provider, model, operation, input_tokens, output_tokens,
                    estimated_cost_usd, latency_ms, request_status, created_at)
                VALUES (?1, ?2, 'OPENAI', ?3, 'COMPANION_TURN', ?4, ?5, ?6, ?7, ?8, ?9)
                """).setParameter(1, ids.next()).setParameter(2, userId).setParameter(3, model)
                .setParameter(4, inputTokens).setParameter(5, outputTokens).setParameter(6, cost)
                .setParameter(7, (int) Math.min(Integer.MAX_VALUE, Math.max(0, latencyMs)))
                .setParameter(8, succeeded ? "SUCCEEDED" : "FAILED")
                .setParameter(9, Timestamp.from(clock.instant())).executeUpdate();
    }
}
