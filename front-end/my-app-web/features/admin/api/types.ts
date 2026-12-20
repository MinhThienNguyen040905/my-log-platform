export interface AdminDashboardData {
  suppressed: boolean;
  activeUsers: number | null;
  journalEntries: number | null;
  dailyCheckins: number | null;
  minimumCohortSize: number;
}

export interface AdminUserItem {
  id: string;
  status: 'ACTIVE' | 'SUSPENDED' | string;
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
  userId: string;
  type: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | string;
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

