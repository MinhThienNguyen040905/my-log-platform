package com.mylog.knowledge.api.request;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;

/** The admin states having read the article again and checked its sources (UC-27). */
public record ApproveKnowledgeVersionRequest(@NotNull @AssertTrue Boolean reviewConfirmed) {}
