package com.mylog.admin.application;

import com.mylog.platform.web.InvalidRequestException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Read-only view of export, report, account deletion and outbox work; the workers retry on their own (UC-25). */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class SystemJobService {
    /** Filter value for "stuck or recently failed", the same rows {@link #attention()} counts. */
    public static final String ATTENTION = "ATTENTION";
    static final Duration OVERDUE = Duration.ofHours(1);
    static final Duration RECENT_FAILURE = Duration.ofDays(7);
    static final int STUCK_DELETION_ATTEMPTS = 5;

    private final SystemJobStore store;
    private final Clock clock;
    public SystemJobService(SystemJobStore store, Clock clock) { this.store = store; this.clock = clock; }

    @Transactional(readOnly = true)
    public List<SystemJobStore.Job> list(String type, String state, UUID before, int limit) {
        if (limit < 1 || limit > 100) throw new InvalidRequestException();
        boolean attention = ATTENTION.equals(state);
        return store.list(parse(SystemJobStore.Type.class, type),
                attention ? null : parse(SystemJobStore.State.class, state), attention, before, limit, limits());
    }

    @Transactional(readOnly = true)
    public long attention() { return store.countAttention(limits()); }

    private SystemJobStore.Limits limits() {
        Instant now = clock.instant();
        return new SystemJobStore.Limits(now.minus(OVERDUE), now.minus(RECENT_FAILURE), STUCK_DELETION_ATTEMPTS);
    }
    private static <E extends Enum<E>> E parse(Class<E> type, String value) {
        if (value == null || value.isEmpty()) return null;
        try { return Enum.valueOf(type, value); }
        catch (IllegalArgumentException e) { throw new InvalidRequestException(); }
    }
}
