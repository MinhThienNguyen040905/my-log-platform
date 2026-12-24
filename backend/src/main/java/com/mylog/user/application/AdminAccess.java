package com.mylog.user.application;

import java.util.Collection;
import java.util.List;
import java.util.Set;

/**
 * Which admin permissions a user holds, for the client to decide what to show on {@code /admin}.
 * Display only: every admin endpoint still checks its own permission.
 */
public final class AdminAccess {
    /** Every admin permission; the ADMIN role holds them all (V30). */
    private static final Set<String> ADMIN_PERMISSIONS = Set.of(
            "admin:dashboard", "users:read-metadata", "users:suspend", "users:manage-plan", "jobs:read", "jobs:retry",
            "feedback:read", "feedback:manage", "knowledge:write", "knowledge:review",
            "usage:read", "safety:manage", "audit:read");
    /** Permissions that open a section of {@code /admin}; the others only unlock actions inside one. */
    private static final Set<String> CONSOLE_PERMISSIONS = Set.of(
            "admin:dashboard", "users:read-metadata", "jobs:read", "feedback:read",
            "knowledge:write", "knowledge:review", "usage:read", "safety:manage");

    private AdminAccess() {}

    /** The admin permissions among {@code authorities}, sorted. */
    public static List<String> adminPermissions(Collection<String> authorities) {
        return authorities.stream().filter(ADMIN_PERMISSIONS::contains).distinct().sorted().toList();
    }

    /** True when at least one permission opens a section of {@code /admin}. */
    public static boolean canOpenConsole(Collection<String> permissions) {
        return permissions.stream().anyMatch(CONSOLE_PERMISSIONS::contains);
    }
}
