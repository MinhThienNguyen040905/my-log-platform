package com.mylog.insight.infrastructure;

import com.mylog.insight.application.JourneyJobStore;
import com.mylog.insight.application.JourneyNightlyService;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.UUID;

/**
 * Queues and runs the nightly journey job (spec/15 §7.1). Off by default ({@code mylog.journey.enabled=false});
 * never on API-only nodes. Queueing happens at {@code mylog.journey.local-hour} in each user's time zone and only
 * for users with work; a job that fails is retried with backoff and never blocks other users.
 */
@Component
@ConditionalOnProperty(prefix = "mylog.journey", name = "enabled", havingValue = "true")
@ConditionalOnExpression("'${mylog.app-profile:all}' != 'api' and '${mylog.identity.enabled:false}' == 'true'")
class JourneyNightlyScheduler {
    private final JourneyNightlyService nightly;
    private final JourneyJobStore jobs;
    private final MeterRegistry metrics;
    private final Clock clock;
    private final int localHour;
    private final String workerId = UUID.randomUUID().toString();

    JourneyNightlyScheduler(JourneyNightlyService nightly, JourneyJobStore jobs, MeterRegistry metrics, Clock clock,
                            @Value("${mylog.journey.local-hour:2}") int localHour) {
        if (localHour < 0 || localHour > 23) throw new IllegalArgumentException("Invalid journey hour");
        this.nightly = nightly; this.jobs = jobs; this.metrics = metrics; this.clock = clock; this.localHour = localHour;
    }

    @Scheduled(fixedDelayString = "${mylog.journey.poll-delay-ms:900000}")
    void enqueue() {
        metrics.counter("mylog.journey.jobs.queued").increment(nightly.enqueueDue(localHour));
    }

    @Scheduled(fixedDelayString = "${mylog.journey.worker-delay-ms:30000}")
    void work() {
        for (int i = 0; i < 20; i++) {
            var job = jobs.claim(workerId, clock.instant());
            if (job.isEmpty()) return;
            try {
                String error = nightly.process(job.get());
                if ("READER_FAILED".equals(error) || "READER_UNAVAILABLE".equals(error) || "GROUPING_FAILED".equals(error))
                    jobs.fail(job.get().jobId(), workerId, clock.instant());
                else jobs.complete(job.get().jobId(), workerId, error, clock.instant());
                metrics.counter("mylog.journey.jobs.completed", "outcome", error == null ? "OK" : error).increment();
            } catch (RuntimeException exception) {
                jobs.fail(job.get().jobId(), workerId, clock.instant());
                metrics.counter("mylog.journey.jobs.errors").increment();
            }
        }
    }
}
