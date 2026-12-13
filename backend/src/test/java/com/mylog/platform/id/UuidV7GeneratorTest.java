package com.mylog.platform.id;

import org.junit.jupiter.api.Test;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

class UuidV7GeneratorTest {
    private static final Instant FIXED_INSTANT = Instant.parse("2026-09-30T03:00:00Z");

    @Test
    void generatesVersionSevenUuidWithRfcVariantAndEmbeddedTimestamp() {
        var generator = new UuidV7Generator(
                Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC),
                new SecureRandom()
        );

        var id = generator.next();
        long extractedTimestamp = (id.getMostSignificantBits() >>> 16) & 0x0000_FFFF_FFFF_FFFFL;

        assertThat(id.version()).isEqualTo(7);
        assertThat(id.variant()).isEqualTo(2);
        assertThat(extractedTimestamp).isEqualTo(FIXED_INSTANT.toEpochMilli());
    }

    @Test
    void producesDifferentIdentifiersAtTheSameMillisecond() {
        var generator = new UuidV7Generator(
                Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC),
                new SecureRandom()
        );

        assertThat(generator.next()).isNotEqualTo(generator.next());
    }

    @Test
    void increasesWithinTheSameMillisecondAndWhenTheClockGoesBack() {
        var now = new java.util.concurrent.atomic.AtomicLong(FIXED_INSTANT.toEpochMilli());
        var clock = new Clock() {
            @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(java.time.ZoneId zone) { return this; }
            @Override public Instant instant() { return Instant.ofEpochMilli(now.get()); }
        };
        var generator = new UuidV7Generator(clock, new SecureRandom());
        java.util.UUID previous = generator.next();
        for (int i = 0; i < 1000; i++) {
            if (i == 500) now.addAndGet(-5); // clock steps back
            var id = generator.next();
            assertThat(unsigned(id)).isGreaterThan(unsigned(previous));
            assertThat(id.version()).isEqualTo(7);
            assertThat(id.variant()).isEqualTo(2);
            previous = id;
        }
    }

    @Test
    void carriesIntoTheNextMillisecondWhenTheRandomPartIsExhausted() {
        // Random bits all ones: the first increment overflows rand_b and rand_a.
        var allOnes = new SecureRandom() {
            @Override public long nextLong() { return -1L; }
        };
        var generator = new UuidV7Generator(Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC), allOnes);
        var first = generator.next();
        var second = generator.next();
        long secondTimestamp = (second.getMostSignificantBits() >>> 16) & 0x0000_FFFF_FFFF_FFFFL;
        assertThat(secondTimestamp).isEqualTo(FIXED_INSTANT.toEpochMilli() + 1);
        assertThat(unsigned(second)).isGreaterThan(unsigned(first));
    }

    /** PostgreSQL orders uuid values as unsigned bytes. */
    private static java.math.BigInteger unsigned(java.util.UUID id) {
        return new java.math.BigInteger(1, java.nio.ByteBuffer.allocate(16)
                .putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits()).array());
    }
}
