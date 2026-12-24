package com.mylog.analysis.application;

import org.junit.jupiter.api.Test;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import static org.junit.jupiter.api.Assertions.*;

class JourneyCallBudgetTest {
    @Test void clampsTimeoutAndRefusesCallsAfterDeadlineThenRestoresTheScope() {
        var now = new AtomicLong();
        try (var budget = new JourneyCallBudget(Duration.ofSeconds(10), now::get)) {
            assertEquals(Duration.ofSeconds(10), JourneyCallBudget.remaining(Duration.ofMinutes(2)));
            now.set(Duration.ofSeconds(9).toNanos());
            assertEquals(Duration.ofSeconds(1), JourneyCallBudget.remaining(Duration.ofMinutes(2)));
            now.set(Duration.ofSeconds(11).toNanos());
            assertEquals(Duration.ZERO, JourneyCallBudget.remaining(Duration.ofMinutes(2)));
        }
        assertEquals(Duration.ofMinutes(2), JourneyCallBudget.remaining(Duration.ofMinutes(2)));
    }

    @Test void nestedBudgetCannotExtendOuterDeadlineAndDoesNotLeakAcrossThreads() throws Exception {
        var now = new AtomicLong();
        try (var outer = new JourneyCallBudget(Duration.ofSeconds(10), now::get)) {
            try (var inner = new JourneyCallBudget(Duration.ofSeconds(30), now::get)) {
                assertEquals(Duration.ofSeconds(10), JourneyCallBudget.remaining(Duration.ofMinutes(2)));
                var timeout = new java.util.concurrent.atomic.AtomicReference<Duration>();
                var thread = new Thread(() -> timeout.set(JourneyCallBudget.remaining(Duration.ofMinutes(2))));
                thread.start(); thread.join(); assertEquals(Duration.ofMinutes(2), timeout.get());
            }
            assertEquals(Duration.ofSeconds(10), JourneyCallBudget.remaining(Duration.ofMinutes(2)));
        }
    }
}
