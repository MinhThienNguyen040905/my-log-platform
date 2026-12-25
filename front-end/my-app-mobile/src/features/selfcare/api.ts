import { apiRequest, jsonBody } from '@/lib/api/client';

/** Contract: spec/09-selfcare/README.md mục 4. Đường dẫn tính từ `/api/v1`. */
export type HabitToolCode = 'BREATHING_2MIN' | 'AMBIENT' | 'VENT_PROMPT';
export type FrequencyType = 'DAILY' | 'WEEKLY';
export type Habit = {
  id: string; goalId: string; title: string; targetValue: number; unit: string;
  frequencyType: FrequencyType | string; daysOfWeek: number[] | null; timezone: string; toolCode?: HabitToolCode | null;
  status: string; version: number; streak: number; completionCount?: number; completedDates: string[];
  /** Ngày đầu tiên nhận đánh dấu; backend cũ không trả. */
  createdOn?: string | null;
  moodAssociation?: { interpretation?: string | null } | null;
};
export type Goal = {
  id: string; category: string; title: string; description: string | null; status: string; version: number; habits: Habit[];
};
export type GoalInput = { category: string; title: string; description?: string | null };
/** `daysOfWeek` chỉ gửi khi `WEEKLY`: backend từ chối thói quen `DAILY` có kèm ngày. */
export type HabitInput = { title: string; targetValue: number; unit: string; frequencyType: FrequencyType; daysOfWeek?: number[]; toolCode?: HabitToolCode | null };

const goalPath = (id: string) => `/self-care/goals/${encodeURIComponent(id)}`;
const habitPath = (id: string) => `/self-care/habits/${encodeURIComponent(id)}`;
const ifMatch = (version: number) => ({ 'If-Match': `"${version}"` });

export async function listGoals(): Promise<Goal[]> {
  return (await apiRequest('/self-care/goals')).json() as Promise<Goal[]>;
}
export async function createGoal(input: GoalInput): Promise<Goal> {
  return (await apiRequest('/self-care/goals', { method: 'POST', ...jsonBody(input) })).json() as Promise<Goal>;
}
export async function updateGoal(goal: Goal, input: Partial<Omit<GoalInput, 'category'>> & { status?: string }): Promise<Goal> {
  return (await apiRequest(goalPath(goal.id), { method: 'PATCH', headers: ifMatch(goal.version), ...jsonBody(input) })).json() as Promise<Goal>;
}
export async function deleteGoal(goalId: string) {
  await apiRequest(goalPath(goalId), { method: 'DELETE' });
}
export async function createHabit(goalId: string, input: HabitInput): Promise<Habit> {
  return (await apiRequest(`${goalPath(goalId)}/habits`, { method: 'POST', ...jsonBody(input) })).json() as Promise<Habit>;
}
export async function updateHabit(habit: Habit, input: Partial<Omit<HabitInput, 'toolCode'>> & { toolCode?: HabitToolCode | ''; status?: string }): Promise<Habit> {
  return (await apiRequest(habitPath(habit.id), { method: 'PATCH', headers: ifMatch(habit.version), ...jsonBody(input) })).json() as Promise<Habit>;
}
export async function deleteHabit(habitId: string) {
  await apiRequest(habitPath(habitId), { method: 'DELETE' });
}
export async function completeHabit(habit: Habit, date: string) {
  await apiRequest(`${habitPath(habit.id)}/completions/${date}`, { method: 'PUT', ...jsonBody({ value: habit.targetValue || 1 }) });
}
/** Ghi nhận theo mã thói quen (gợi ý "ghi nhận hôm nay" của trợ lý chỉ có `habitId`). */
export async function completeHabitById(habitId: string, date: string, value: number) {
  await apiRequest(`${habitPath(habitId)}/completions/${date}`, { method: 'PUT', ...jsonBody({ value }) });
}
export async function undoHabit(habitId: string, date: string) {
  await apiRequest(`${habitPath(habitId)}/completions/${date}`, { method: 'DELETE' });
}
