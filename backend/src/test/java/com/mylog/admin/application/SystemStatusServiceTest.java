package com.mylog.admin.application;

import com.mylog.admin.application.SystemStatusService.Level;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Thresholds of UC-31 §5. */
class SystemStatusServiceTest {
    @Test void aiIsAProblemOnlyWhenNothingSucceeds() {
        assertEquals(Level.OK, SystemStatusService.ai(0, 0));
        assertEquals(Level.ATTENTION, SystemStatusService.ai(1, 0));
        assertEquals(Level.ATTENTION, SystemStatusService.ai(9, 1));
        assertEquals(Level.PROBLEM, SystemStatusService.ai(3, 0));
    }
    @Test void queueFollowsTheLongestWait() {
        assertEquals(Level.OK, SystemStatusService.queue(899));
        assertEquals(Level.ATTENTION, SystemStatusService.queue(900));
        assertEquals(Level.PROBLEM, SystemStatusService.queue(3600));
    }
    @Test void tokenLimitNeedsAConfiguredMark() {
        assertEquals(Level.NOT_CONFIGURED, SystemStatusService.limit(5_000, 0));
        assertEquals(Level.OK, SystemStatusService.limit(799, 1000));
        assertEquals(Level.ATTENTION, SystemStatusService.limit(800, 1000));
        assertEquals(Level.PROBLEM, SystemStatusService.limit(1000, 1000));
    }
    @Test void apiErrorsUseTheRateAndIgnoreAFewErrorsForAProblem() {
        assertEquals(Level.OK, SystemStatusService.api(0, 0));
        assertEquals(Level.OK, SystemStatusService.api(1000, 9));
        assertEquals(Level.ATTENTION, SystemStatusService.api(1000, 10));
        assertEquals(Level.ATTENTION, SystemStatusService.api(10, 4));
        assertEquals(Level.PROBLEM, SystemStatusService.api(100, 5));
    }
}
