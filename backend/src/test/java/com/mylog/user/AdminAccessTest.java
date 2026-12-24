package com.mylog.user;

import com.mylog.user.application.AdminAccess;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AdminAccessTest {
    @Test void keepsOnlyAdminPermissionsSorted() {
        assertEquals(List.of("feedback:manage", "feedback:read", "users:read-metadata"),
                AdminAccess.adminPermissions(Set.of("ROLE_ADMIN", "users:read-metadata",
                        "feedback:read", "feedback:manage", "something:else")));
        assertEquals(List.of(), AdminAccess.adminPermissions(Set.of("ROLE_USER")));
    }

    @Test void consoleOpensOnlyForPermissionsWithASection() {
        assertFalse(AdminAccess.canOpenConsole(List.of()));
        assertFalse(AdminAccess.canOpenConsole(List.of("audit:read")));
        assertFalse(AdminAccess.canOpenConsole(List.of("users:suspend", "users:manage-plan", "jobs:retry", "feedback:manage")));
        assertEquals(List.of("users:manage-plan"), AdminAccess.adminPermissions(Set.of("users:manage-plan")));
        assertTrue(AdminAccess.canOpenConsole(List.of("feedback:read")));
        assertTrue(AdminAccess.canOpenConsole(List.of("knowledge:review")));
        assertTrue(AdminAccess.canOpenConsole(List.of("admin:dashboard")));
        assertTrue(AdminAccess.canOpenConsole(List.of("usage:read")));
        assertTrue(AdminAccess.canOpenConsole(List.of("safety:manage")));
    }
}
