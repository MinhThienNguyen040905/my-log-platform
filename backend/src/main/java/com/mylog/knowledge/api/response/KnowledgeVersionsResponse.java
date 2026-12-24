package com.mylog.knowledge.api.response;

import com.mylog.knowledge.application.query.KnowledgeVersionSummary;
import java.util.List;

public record KnowledgeVersionsResponse(List<KnowledgeVersionSummary> items) {}
