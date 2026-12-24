package com.mylog.knowledge.api.response;

import com.mylog.knowledge.application.query.KnowledgeItemPage;
import com.mylog.knowledge.application.query.KnowledgeItemSummary;
import java.util.List;
import java.util.UUID;

public record KnowledgeItemsResponse(List<KnowledgeItemSummary> items, UUID nextCursor) {
    public static KnowledgeItemsResponse from(KnowledgeItemPage page) {
        return new KnowledgeItemsResponse(page.items(), page.nextCursor());
    }
}
