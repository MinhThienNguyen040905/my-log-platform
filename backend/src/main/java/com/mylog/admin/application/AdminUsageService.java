package com.mylog.admin.application;

import com.mylog.admin.application.UsageStore.DailyUsage;
import com.mylog.admin.application.UsageStore.OperationUsage;
import com.mylog.admin.application.UsageStore.Usage;
import com.mylog.admin.application.UsageStore.UserUsage;
import com.mylog.identity.application.AccountPlan;
import com.mylog.identity.application.AdminAccountService;
import com.mylog.platform.web.InvalidRequestException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

/** API and AI usage for the admin console (UC-31). Days are UTC. */
@Service
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class AdminUsageService {
    public static final int RETENTION_DAYS = 90;
    private static final int TOP_USERS = 20;

    public record Period(int days, LocalDate from, LocalDate to) {}
    public record RankedUser(UUID userId, String effectivePlan, Usage usage) {}
    public record Overview(Period period, Usage totals, List<DailyUsage> daily, List<OperationUsage> operations,
                           List<RankedUser> topUsers) {}
    public record UserView(Period period, Usage totals, List<DailyUsage> daily) {}

    private final UsageStore store;
    private final AdminAccountService accounts;
    private final Clock clock;
    public AdminUsageService(UsageStore store, AdminAccountService accounts, Clock clock) {
        this.store = store; this.accounts = accounts; this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Overview overview(int days, String sort) {
        Period period = period(days);
        UsageStore.Sort by = switch (sort) {
            case "cost" -> UsageStore.Sort.COST;
            case "aiCalls" -> UsageStore.Sort.AI_CALLS;
            case "requests" -> UsageStore.Sort.REQUESTS;
            case "rateLimited" -> UsageStore.Sort.RATE_LIMITED;
            default -> throw new InvalidRequestException();
        };
        List<DailyUsage> daily = store.daily(null, period.from(), period.to());
        return new Overview(period, total(daily), daily, store.operations(period.from(), period.to()),
                store.topUsers(period.from(), period.to(), by, TOP_USERS).stream().map(this::ranked).toList());
    }

    /** Opening one person's usage is audited. */
    @Transactional
    public UserView user(UUID actor, UUID target, int days) {
        Period period = period(days);
        accounts.get(target);
        store.auditRead(actor, target, clock.instant());
        List<DailyUsage> daily = store.daily(target, period.from(), period.to());
        return new UserView(period, total(daily), daily);
    }

    @Transactional
    public void purgeExpired() { store.purgeBefore(today().minusDays(RETENTION_DAYS)); }

    private RankedUser ranked(UserUsage row) {
        return new RankedUser(row.userId(),
                new AccountPlan(row.planTier(), row.planExpiresAt()).effectiveTier(clock.instant()), row.usage());
    }
    private Period period(int days) {
        if (days != 7 && days != 30) throw new InvalidRequestException();
        return new Period(days, today().minusDays(days - 1L), today());
    }
    private LocalDate today() { return LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC); }

    static Usage total(List<DailyUsage> days) {
        return days.stream().map(DailyUsage::usage).reduce(new Usage(0, 0, 0, 0, 0, BigDecimal.ZERO), (a, b) ->
                new Usage(a.requests() + b.requests(), a.serverErrors() + b.serverErrors(),
                        a.rateLimited() + b.rateLimited(), a.aiCalls() + b.aiCalls(), a.tokens() + b.tokens(),
                        a.estimatedCostUsd().add(b.estimatedCostUsd())));
    }
}
