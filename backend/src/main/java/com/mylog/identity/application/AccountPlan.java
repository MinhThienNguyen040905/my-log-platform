package com.mylog.identity.application;

import java.time.Instant;

/**
 * Account plan as stored on the user (spec 14-admin UC-30). A label only: no feature checks it yet.
 * {@code expiresAt} is null for FREE and for PRO without an end date.
 */
public record AccountPlan(String tier, Instant expiresAt) {
    public static final String FREE = "FREE";
    public static final String PRO = "PRO";
    public static final AccountPlan FREE_PLAN = new AccountPlan(FREE, null);

    /** PRO while the stored plan is PRO and not yet expired; FREE otherwise. Computed on read, no job downgrades. */
    public String effectiveTier(Instant now) {
        return PRO.equals(tier) && (expiresAt == null || expiresAt.isAfter(now)) ? PRO : FREE;
    }

    /** What the account owner sees: the effective plan, keeping the expiry only while Pro. */
    public AccountPlan effective(Instant now) {
        return PRO.equals(effectiveTier(now)) ? this : FREE_PLAN;
    }
}
