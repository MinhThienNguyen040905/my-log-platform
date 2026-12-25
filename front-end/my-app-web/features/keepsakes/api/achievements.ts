import { apiJson, apiJsonBody } from '@/lib/api/client';

/** Codes this version can show; anything newer from the backend is left out. */
export const ACHIEVEMENT_CODES = ['FIRST_ENTRY', 'FIRST_CHECKIN', 'FIRST_LETTER', 'DAYS_7', 'DAYS_30', 'DAYS_100', 'DAYS_365',
  'CAME_BACK', 'GOAL_DONE', 'HABIT_10', 'HABIT_50', 'WINS_5', 'WINS_20'] as const;
export type AchievementCode = typeof ACHIEVEMENT_CODES[number];
export type Achievement = { code: AchievementCode; earnedOn: string };
export type AchievementSummary = { firstEntryOn: string | null; writingDays: number; habitCompletions: number; wins: number };
export type Achievements = { earned: Achievement[]; newlyEarned: AchievementCode[]; summary: AchievementSummary };

const known = (code: string) => (ACHIEVEMENT_CODES as readonly string[]).includes(code);

/** Reads what is recorded; does not use up the "newly earned" announcement. */
export async function listAchievements(): Promise<Achievement[]> {
  return (await apiJson<{ earned: Achievement[] }>('keepsakes/achievements')).earned.filter((item) => known(item.code));
}
/** Records what was reached since the last time; `newlyEarned` names each code once. */
export async function refreshAchievements(): Promise<Achievements> {
  const result = await apiJson<Achievements>('keepsakes/achievements:refresh', { method: 'POST', ...apiJsonBody({}) });
  return { ...result, earned: result.earned.filter((item) => known(item.code)), newlyEarned: result.newlyEarned.filter(known) };
}

/** Version 0 until the first save. */
export type Motivation = { text: string | null; version: number };
export function getMotivation(): Promise<Motivation> { return apiJson('keepsakes/motivation'); }
export function saveMotivation(text: string, version: number): Promise<Motivation> {
  return apiJson('keepsakes/motivation', { method: 'PUT', ...apiJsonBody({ text }, { 'If-Match': `"${version}"` }) });
}
