package com.mylog.knowledge.application.query;

import java.util.List;
import java.util.UUID;

public record KnowledgeItemPage(List<KnowledgeItemSummary> items, UUID nextCursor) {}
