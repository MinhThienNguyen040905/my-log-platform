import { apiJson, apiJsonBody, apiQuery, apiResponse } from '@/lib/api/client';
import type { AdminActionPayload, AdminActionsResponse, ChangePlanPayload, AdminDashboardData, AdminJobsResponse, AdminUsage, AdminUserItem, AdminUsersResponse, AdminUserUsage, SystemJobsResponse, SystemStatus, UsageDays, UsageSort } from './types';

export const fetchAdminDashboard = () => apiJson<AdminDashboardData>('admin/dashboard');

export const fetchAdminUsers = (cursor?: string, limit = 20) =>
  apiJson<AdminUsersResponse>(`admin/users${apiQuery({ cursor, limit })}`);

export const fetchAdminUserMetadata = (userId: string) =>
  apiJson<AdminUserItem>(`admin/users/${encodeURIComponent(userId)}/metadata`);

/** Exact address only, in the body so it never reaches a URL. Every call is audited; 404 when nobody uses it. */
export const lookupAdminUser = (email: string) =>
  apiJson<AdminUserItem>('admin/users:lookup', { method: 'POST', ...apiJsonBody({ email }) });

export const fetchAdminUserActions = (userId: string, cursor?: string) =>
  apiJson<AdminActionsResponse>(`admin/users/${encodeURIComponent(userId)}/actions${apiQuery({ cursor, limit: 20 })}`);

export const suspendAdminUser = (userId: string, payload: AdminActionPayload) =>
  apiJson<AdminUserItem>(`admin/users/${encodeURIComponent(userId)}:suspend`, {
    method: 'POST', ...apiJsonBody(payload),
  });

export const restoreAdminUser = (userId: string, payload: AdminActionPayload) =>
  apiJson<AdminUserItem>(`admin/users/${encodeURIComponent(userId)}:restore`, {
    method: 'POST', ...apiJsonBody(payload),
  });

export const changeAdminUserPlan = (userId: string, payload: ChangePlanPayload) =>
  apiJson<AdminUserItem>(`admin/users/${encodeURIComponent(userId)}/plan`, {
    method: 'PUT', ...apiJsonBody(payload),
  });

export const fetchAdminJobs = (cursor?: string, limit = 20) =>
  apiJson<AdminJobsResponse>(`admin/ai-jobs${apiQuery({ cursor, limit })}`);

export async function retryAdminJob(jobId: string): Promise<boolean> {
  const response = await apiResponse(`admin/ai-jobs/${encodeURIComponent(jobId)}:retry`, { method: 'POST' });
  return response.status === 202;
}

export const fetchSystemJobs = (filter: { type?: string; state?: string }, cursor?: string) =>
  apiJson<SystemJobsResponse>(`admin/system-jobs${apiQuery({ type: filter.type || undefined, state: filter.state || undefined, cursor, limit: 50 })}`);

export const fetchSystemJobsSummary = () => apiJson<{ attention: number }>('admin/system-jobs/summary');

export const fetchSystemStatus = () => apiJson<SystemStatus>('admin/system-status');

export const fetchAdminUsage = (days: UsageDays, sort: UsageSort) =>
  apiJson<AdminUsage>(`admin/usage${apiQuery({ days, sort })}`);

/** Every call writes an audit entry (UC-31): call it only when the admin asks for this person. */
export const fetchAdminUserUsage = (userId: string, days: UsageDays) =>
  apiJson<AdminUserUsage>(`admin/users/${encodeURIComponent(userId)}/usage${apiQuery({ days })}`);
