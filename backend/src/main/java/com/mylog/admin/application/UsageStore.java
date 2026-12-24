package com.mylog.admin.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface UsageStore {
    record RequestCounts(long requests, long serverErrors, long rateLimited) {
        RequestCounts plus(RequestCounts other) {
            return new RequestCounts(requests + other.requests, serverErrors + other.serverErrors,
                    rateLimited + other.rateLimited);
        }
    }
    record Usage(long requests, long serverErrors, long rateLimited, long aiCalls, long tokens,
                 BigDecimal estimatedCostUsd) {}
    record DailyUsage(LocalDate date, Usage usage) {}
    record OperationUsage(String operation, String model, long aiCalls, long tokens, BigDecimal estimatedCostUsd) {}
    record UserUsage(UUID userId, String planTier, Instant planExpiresAt, Usage usage) {}
    enum Sort { COST, AI_CALLS, REQUESTS, RATE_LIMITED }

    record AiHealth(long failed, long succeeded) {}
    record Queue(long waiting, Instant oldestDue) {}

    /** Adds to the day's counters; does nothing when the account no longer exists. */
    void addRequests(UUID userId, LocalDate date, RequestCounts counts);
    /** One row per UTC day in the range, zero days included. {@code userId} null means everyone. */
    List<DailyUsage> daily(UUID userId, LocalDate from, LocalDate to);
    List<OperationUsage> operations(LocalDate from, LocalDate to);
    List<UserUsage> topUsers(LocalDate from, LocalDate to, Sort sort, int limit);
    /** Provider calls that failed or succeeded since {@code since}. */
    AiHealth aiHealth(Instant since);
    /** Jobs that are due at {@code now} but not started. */
    Queue queue(Instant now);
    void auditRead(UUID actor, UUID target, Instant now);
    void purgeBefore(LocalDate date);
}
