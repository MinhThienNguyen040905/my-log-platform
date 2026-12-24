package com.mylog.admin.api.response;

import java.util.List;
import java.util.UUID;

public record AdminActionsResponse(List<AdminActionResponse> items, UUID nextCursor) {}
