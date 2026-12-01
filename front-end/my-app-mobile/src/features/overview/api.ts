import { apiRequest } from '@/lib/api/client';

export type DailyMetric = { date: string; source: string | null; journalCount: number;
  moodScore: number | null; stressScore: number | null; energyScore: number | null; sleepMinutes: number | null };
export type Dashboard = { range: string; timezone: string; from: string; to: string;
  timeline: DailyMetric[]; topMoods?: { code: string; count: number }[]; topEmotions: { code: string; count: number }[];
  topTopics: { code: string; count: number }[]; currentJournalStreak: number;
  longestJournalStreak: number; journalEntryCount: number; moodSampleSize: number };
export type Insight = { id: string; type: string; from: string; to: string; direction: string;
  strength: number | null; sampleSize: number; narrative: string | null };
export type Report = { id: string; type: string; from: string; to: string; status: string;
  sampleSize: number; narrative: string | null; metrics: Record<string, unknown> };
export type Page<T> = { items: T[]; nextCursor: string | null };
export type AccountSession = { id: string; deviceName: string | null; createdAt: string;
  lastUsedAt: string | null; expiresAt: string };

export async function getDashboard(range: '7d' | '30d' | '90d' = '30d'): Promise<Dashboard> {
  return (await apiRequest(`/dashboard?range=${range}`)).json() as Promise<Dashboard>;
}
export async function listInsights(cursor?: string): Promise<Page<Insight>> {
  return (await apiRequest(`/insights?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json() as Promise<Page<Insight>>;
}
export async function listReports(cursor?: string): Promise<Page<Report>> {
  return (await apiRequest(`/reports?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json() as Promise<Page<Report>>;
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
