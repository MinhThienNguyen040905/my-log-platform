import type { Goal, Habit } from '../api/self-care';

/** Monday to Sunday of the week containing `today` (ISO dates, no timezone involved). */
export function weekOf(today: string): string[] {
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10));
}

/** `weekday`: 1 = Monday … 7 = Sunday, as in the API. */
export function isScheduled(habit: Habit, weekday: number): boolean {
  return habit.frequencyType !== 'WEEKLY' || habit.daysOfWeek.includes(weekday);
}

/** Every day of the month containing `today`. */
export function monthOf(today: string): string[] {
  const [year, month] = today.split('-').map(Number);
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
}

/** All habits, the ones the backend accepts completions for (habit and goal both ACTIVE) first. */
export function listHabits(goals: Goal[]): { habit: Habit; trackable: boolean }[] {
  const rows = goals.flatMap((goal) => (goal.habits ?? []).map((habit) => ({ habit, trackable: goal.status === 'ACTIVE' && habit.status === 'ACTIVE' })));
  return [...rows.filter((row) => row.trackable), ...rows.filter((row) => !row.trackable)];
}
