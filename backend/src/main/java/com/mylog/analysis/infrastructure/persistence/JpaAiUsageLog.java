package com.mylog.analysis.infrastructure.persistence;

import com.mylog.analysis.application.AiUsageLog;
import com.mylog.analysis.infrastructure.persistence.entity.AiUsageRecord;
import com.mylog.platform.id.IdGenerator;
import jakarta.persistence.EntityManager;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
class JpaAiUsageLog implements AiUsageLog {
    private final EntityManager em;
    private final IdGenerator ids;

    JpaAiUsageLog(EntityManager em, IdGenerator ids) { this.em = em; this.ids = ids; }

    @Override @Transactional
    public void record(Call call) {
        AiUsageRecord row = new AiUsageRecord();
        row.id = ids.next();
        row.userId = call.userId();
        row.operation = call.operation();
        row.provider = call.provider();
        row.model = call.model();
        row.inputTokens = Math.max(0, call.inputTokens());
        row.outputTokens = Math.max(0, call.outputTokens());
        row.estimatedCostUsd = call.estimatedCostUsd();
        row.latencyMs = (int) Math.clamp(call.latencyMs(), 0, Integer.MAX_VALUE);
        row.requestStatus = call.succeeded() ? "SUCCEEDED" : "FAILED";
        row.createdAt = call.at();
        em.persist(row);
    }
}
