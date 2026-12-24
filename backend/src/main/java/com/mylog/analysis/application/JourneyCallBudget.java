package com.mylog.analysis.application;

import java.time.Duration;
import java.util.function.LongSupplier;

/** Bounds synchronous provider calls in a journey job below its lease. Scope always closes on failure. */
public final class JourneyCallBudget implements AutoCloseable {
    private static final ThreadLocal<JourneyCallBudget> CURRENT = new ThreadLocal<>();
    private final JourneyCallBudget previous;
    private final LongSupplier nanos;
    private final long deadline;

    public JourneyCallBudget(Duration duration) { this(duration, System::nanoTime); }

    JourneyCallBudget(Duration duration, LongSupplier nanos) {
        if (duration.isNegative() || duration.isZero()) throw new IllegalArgumentException("Invalid journey call budget");
        this.nanos = nanos; this.deadline = nanos.getAsLong() + duration.toNanos();
        previous = CURRENT.get(); CURRENT.set(this);
    }

    /** Zero means no request may start. An inner scope cannot extend an outer deadline. */
    public static Duration remaining(Duration configured) {
        JourneyCallBudget current = CURRENT.get();
        long allowed = configured.toNanos();
        while (current != null) {
            allowed = Math.min(allowed, current.deadline - current.nanos.getAsLong());
            current = current.previous;
        }
        return allowed < Duration.ofSeconds(1).toNanos() ? Duration.ZERO : Duration.ofNanos(allowed);
    }

    @Override public void close() {
        if (previous == null) CURRENT.remove(); else CURRENT.set(previous);
    }
}
