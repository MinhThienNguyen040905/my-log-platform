package com.mylog.admin.application;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Counts signed-in API requests per user and UTC day (UC-31). Counts are gathered in memory and written in
 * batches, so a request never waits for this; a crash loses at most the last few seconds.
 */
@Component
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class ApiUsageRecorder {
    private static final Logger log = LoggerFactory.getLogger(ApiUsageRecorder.class);
    private record Key(UUID userId, LocalDate date) {}

    private final ConcurrentHashMap<Key, UsageStore.RequestCounts> pending = new ConcurrentHashMap<>();
    private final UsageStore store;
    private final Clock clock;
    public ApiUsageRecorder(UsageStore store, Clock clock) { this.store = store; this.clock = clock; }

    public void record(UUID userId, int status) {
        add(new Key(userId, LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)),
                new UsageStore.RequestCounts(1, status >= 500 ? 1 : 0, status == 429 ? 1 : 0));
    }

    @Scheduled(fixedDelayString = "${mylog.usage.flush-delay-ms:15000}")
    @PreDestroy
    public void flush() {
        for (Key key : pending.keySet()) {
            UsageStore.RequestCounts counts = pending.remove(key);
            if (counts == null) continue;
            try {
                store.addRequests(key.userId(), key.date(), counts);
            } catch (RuntimeException e) {
                add(key, counts);
                log.warn("Usage counts not written, retrying later: {}", e.getClass().getSimpleName());
                return;
            }
        }
    }

    private void add(Key key, UsageStore.RequestCounts counts) {
        pending.merge(key, counts, UsageStore.RequestCounts::plus);
    }
}
