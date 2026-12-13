package com.mylog.platform.id;

import java.security.SecureRandom;
import java.time.Clock;
import java.util.Objects;
import java.util.UUID;

/**
 * Generates RFC 9562 UUID version 7 identifiers that are strictly increasing within this generator, also
 * within one millisecond and when the clock steps back (RFC 9562 §6.2, method 2: the random part of the
 * previous id is incremented). Rows ordered by id therefore keep creation order even when written in the same
 * millisecond, e.g. two consent decisions.
 */
public final class UuidV7Generator implements IdGenerator {
    private static final long TIMESTAMP_MASK = 0x0000_FFFF_FFFF_FFFFL;
    private static final long RAND_A_MASK = 0x0FFFL;
    private static final long RAND_B_MASK = 0x3FFF_FFFF_FFFF_FFFFL;
    private static final long VERSION_7 = 0x7000L;
    private static final long RFC_4122_VARIANT = 0x8000_0000_0000_0000L;

    private final Clock clock;
    private final SecureRandom random;
    private long lastTimestamp = -1;
    private long lastRandomA;
    private long lastRandomB;

    public UuidV7Generator(Clock clock, SecureRandom random) {
        this.clock = Objects.requireNonNull(clock);
        this.random = Objects.requireNonNull(random);
    }

    @Override
    public synchronized UUID next() {
        long timestamp = clock.millis() & TIMESTAMP_MASK;
        long randomA;
        long randomB;
        if (timestamp > lastTimestamp) {
            randomA = random.nextLong() & RAND_A_MASK;
            randomB = random.nextLong() & RAND_B_MASK;
        } else {
            // Same millisecond or the clock went back: continue from the previous id.
            timestamp = lastTimestamp;
            randomA = lastRandomA;
            randomB = (lastRandomB + 1) & RAND_B_MASK;
            if (randomB == 0) {
                randomA = (randomA + 1) & RAND_A_MASK;
                if (randomA == 0) timestamp = (timestamp + 1) & TIMESTAMP_MASK; // 74 bits exhausted: borrow 1 ms
            }
        }
        lastTimestamp = timestamp;
        lastRandomA = randomA;
        lastRandomB = randomB;

        long mostSignificantBits = (timestamp << 16) | VERSION_7 | randomA;
        long leastSignificantBits = RFC_4122_VARIANT | randomB;
        return new UUID(mostSignificantBits, leastSignificantBits);
    }
}
