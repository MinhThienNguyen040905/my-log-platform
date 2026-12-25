import { apiRequest, jsonBody } from '@/lib/api/client';

export type DailyMetric = { date: string; source: string | null; journalCount: number;
  moodScore: number | null; stressScore: number | null; energyScore: number | null; sleepMinutes: number | null };
export type Dashboard = { range: string; timezone: string; from: string; to: string;
  timeline: DailyMetric[]; topMoods?: { code: string; count: number }[]; topEmotions: { code: string; count: number }[];
  topTopics: { code: string; count: number }[]; currentJournalStreak: number;
  longestJournalStreak: number; journalEntryCount: number; moodSampleSize: number };
/** Một điểm dữ liệu làm căn cứ (spec UC-15): ngày, chỉ số (`MOOD_SCORE`, `EMOTION_…`) và giá trị. */
export type Evidence = { source: string; date: string; metric: string; value: number };
export type Insight = { id: string; type: string; from: string; to: string; direction: string;
  strength: number | null; sampleSize: number; narrative: string | null;
  /** `pattern-…` là góc nhìn 30 ngày; giá trị khác là góc nhìn cũ của báo cáo tuần/tháng. */
  algorithmVersion: string; generatedBy: 'RULE' | 'STATISTICAL' | 'AI_ASSISTED' | string; evidence: Evidence[] };
export type ReportType = 'WEEKLY' | 'MONTHLY';
export type Report = { id: string; type: string; from: string; to: string; status: string; version: number;
  sampleSize: number; narrative: string | null; metrics: Record<string, unknown>; generatedBy: string | null; timezone?: string;
  /** Chỉ có ở `GET /reports/{id}`; danh sách không trả hai trường này. */
  evidence?: Evidence[]; entryTitles?: Record<string, string> | null };
/** Mỗi tuần được tạo lại một lần; `availableFrom` là thứ Hai kế tiếp khi đã dùng. */
export type RegenerationAllowance = { available: boolean; availableFrom: string };
export async function getReportAvailability(): Promise<{ enabled: boolean }> {
  return (await apiRequest('/reports/availability')).json() as Promise<{ enabled: boolean }>;
}
export type Page<T> = { items: T[]; nextCursor: string | null };
export type AccountSession = { id: string; deviceName: string | null; createdAt: string;
  lastUsedAt: string | null; expiresAt: string; current?: boolean };

export async function getDashboard(range: '7d' | '30d' | '90d' = '30d'): Promise<Dashboard> {
  return (await apiRequest(`/dashboard?range=${range}`)).json() as Promise<Dashboard>;
}
export async function listInsights(cursor?: string): Promise<Page<Insight>> {
  return (await apiRequest(`/insights?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json() as Promise<Page<Insight>>;
}
/** Tính lại góc nhìn 30 ngày trên máy chủ (20 lần/giờ). */
export async function refreshInsights(): Promise<Page<Insight>> {
  return (await apiRequest('/insights:refresh', { method: 'POST' })).json() as Promise<Page<Insight>>;
}
export async function hideInsight(id: string) {
  await apiRequest(`/insights/${encodeURIComponent(id)}`, { method: 'PATCH', ...jsonBody({ status: 'HIDDEN' }) });
}
export async function listReports(cursor?: string, type?: ReportType): Promise<Page<Report>> {
  const query = new URLSearchParams({ limit: '20', ...(type ? { type } : {}), ...(cursor ? { cursor } : {}) });
  return (await apiRequest(`/reports?${query}`)).json() as Promise<Page<Report>>;
}
/** Báo cáo của tuần/tháng gần nhất đã kết thúc; đã có thì máy chủ trả bản cũ. */
export async function createReport(type: ReportType): Promise<Report> {
  return (await apiRequest('/reports', { method: 'POST', ...jsonBody({ type }) })).json() as Promise<Report>;
}
export async function getRegenerationAllowance(): Promise<RegenerationAllowance> {
  return (await apiRequest('/reports/regeneration')).json() as Promise<RegenerationAllowance>;
}
/** Phiên bản mới với dữ liệu mới nhất; bản cũ giữ nguyên. `409` khi tuần này đã tạo lại. */
export async function regenerateReport(id: string): Promise<Report> {
  return (await apiRequest(`/reports/${encodeURIComponent(id)}:regenerate`, { method: 'POST' })).json() as Promise<Report>;
}
export async function getReport(id: string): Promise<Report> {
  return (await apiRequest(`/reports/${encodeURIComponent(id)}`)).json() as Promise<Report>;
}
export async function listSessions(): Promise<AccountSession[]> {
  return (await apiRequest('/me/sessions')).json() as Promise<AccountSession[]>;
}
export async function revokeSession(id: string) {
  await apiRequest(`/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
export async function revokeOtherSessions() {
  await apiRequest('/me/sessions?exceptCurrent=true', { method: 'DELETE' });
}
