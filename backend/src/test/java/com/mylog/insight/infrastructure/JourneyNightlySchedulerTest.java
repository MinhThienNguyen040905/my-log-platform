package com.mylog.insight.infrastructure;

import com.mylog.insight.application.JourneyJobStore;
import com.mylog.insight.application.JourneyNightlyService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.*;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class JourneyNightlySchedulerTest {
    @Test void providerFailuresUseRetryBackoffRatherThanSuccessfulCompletion() {
        for (String status : List.of("READER_FAILED", "READER_UNAVAILABLE", "GROUPING_FAILED")) {
            var nightly = mock(JourneyNightlyService.class); var jobs = mock(JourneyJobStore.class);
            var job = new JourneyJobStore.Claimed(UUID.randomUUID(), UUID.randomUUID(), LocalDate.now(), Instant.now());
            when(jobs.claim(anyString(), any())).thenReturn(Optional.of(job), Optional.empty());
            when(nightly.process(job)).thenReturn(status);
            new JourneyNightlyScheduler(nightly, jobs, new SimpleMeterRegistry(), Clock.systemUTC(), 2).work();
            verify(jobs).fail(eq(job.jobId()), anyString(), any());
            verify(jobs, never()).complete(any(), anyString(), any(), any());
        }
    }
}
