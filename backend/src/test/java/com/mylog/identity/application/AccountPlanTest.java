package com.mylog.identity.application;

import org.junit.jupiter.api.Test;
import java.time.Instant;
import static org.junit.jupiter.api.Assertions.assertEquals;

class AccountPlanTest {
    private static final Instant NOW = Instant.parse("2026-10-10T00:00:00Z");

    @Test void proCountsOnlyUntilItExpires() {
        assertEquals("FREE", AccountPlan.FREE_PLAN.effectiveTier(NOW));
        assertEquals("PRO", new AccountPlan("PRO", null).effectiveTier(NOW));
        assertEquals("PRO", new AccountPlan("PRO", NOW.plusSeconds(1)).effectiveTier(NOW));
        assertEquals("FREE", new AccountPlan("PRO", NOW).effectiveTier(NOW));
        assertEquals("FREE", new AccountPlan("PRO", NOW.minusSeconds(1)).effectiveTier(NOW));
    }

    @Test void ownerSeesExpiryOnlyWhileProIsInForce() {
        AccountPlan active = new AccountPlan("PRO", NOW.plusSeconds(3600));
        assertEquals(active, active.effective(NOW));
        assertEquals(AccountPlan.FREE_PLAN, new AccountPlan("PRO", NOW.minusSeconds(1)).effective(NOW));
    }
}
