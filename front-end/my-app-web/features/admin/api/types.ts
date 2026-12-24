export interface AdminDashboardData {
  suppressed: boolean;
  activeUsers: number | null;
  journalEntries: number | null;
  dailyCheckins: number | null;
  minimumCohortSize: number;
}

export interface AdminUserItem {
  id: string;
  /** ACTIVE, SUSPENDED, PENDING, DELETION_PENDING or DELETED. */
  status: string;
  createdAt: string;
  lastLoginAt: string | null;
  version: number;
  /** Stored plan (UC-30); `effectivePlan` is the one in force now (an expired Pro reads as FREE). */
  plan: AccountPlan;
  planExpiresAt: string | null;
  effectivePlan: AccountPlan;
}

export type AccountPlan = 'FREE' | 'PRO';

export interface AdminUsersResponse {
  items: AdminUserItem[];
  nextCursor: string | null;
}

export interface AdminJobItem {
  id: string;
  userId: string | null;
  type: string;
  /** PENDING, RETRY_WAIT, PROCESSING, SUCCEEDED, FAILED or DEAD. */
  status: string;
  attempt: number;
  errorCode: string | null;
  createdAt: string;
  availableAt: string;
}

export interface AdminJobsResponse {
  items: AdminJobItem[];
  nextCursor: string | null;
}

export interface AdminActionPayload {
  reasonCode: string;
}

/** `expiresAt` null keeps Pro without an end date; must be null for FREE. */
export interface ChangePlanPayload {
  plan: AccountPlan;
  expiresAt: string | null;
  reasonCode: string;
}


/** UC-31. Counters only; days are UTC. */
export interface Usage {
  requests: number;
  serverErrors: number;
  rateLimited: number;
  aiCalls: number;
  tokens: number;
  estimatedCostUsd: number;
}

export interface DailyUsage extends Usage {
  /** ISO date. */
  date: string;
}

export type UsageDays = 7 | 30;
export type UsageSort = 'cost' | 'aiCalls' | 'requests' | 'rateLimited';

export interface AdminUserUsage {
  days: UsageDays;
  from: string;
  to: string;
  totals: Usage;
  daily: DailyUsage[];
}

export interface AdminUsage extends AdminUserUsage {
  operations: { operation: string; model: string; aiCalls: number; tokens: number; estimatedCostUsd: number }[];
  topUsers: (Usage & { userId: string; effectivePlan: AccountPlan })[];
}

export type StatusLevel = 'OK' | 'ATTENTION' | 'PROBLEM' | 'NOT_CONFIGURED';

export interface SystemStatus {
  checkedAt: string;
  ai: { level: StatusLevel; failedCalls: number };
  queue: { level: StatusLevel; waiting: number; oldestWaitSeconds: number };
  aiLimit: { level: StatusLevel; usedTokens: number; limitTokens: number; resetsAt: string };
  api: { level: StatusLevel; requests: number; serverErrors: number };
}
