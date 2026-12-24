package com.mylog.admin.api.response;

import com.mylog.admin.application.SystemJobStore;

import java.util.List;
import java.util.UUID;

public record SystemJobsResponse(List<SystemJobStore.Job> items, UUID nextCursor) {}
