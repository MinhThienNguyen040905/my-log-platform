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

/** Habits the backend accepts completions for. */
export function activeHabits(goals: Goal[]): Habit[] {
  return goals.filter((goal) => goal.status === 'ACTIVE').flatMap((goal) => goal.habits ?? []).filter((habit) => habit.status === 'ACTIVE');
}

/** HabitTrackerCard keeps per-device ticks that win over the server; drop the one just saved so both screens agree. */
export function forgetLocalTick(userId: string, habitId: string, date: string): void {
  try {
    const key = `mylog_habit_checks_${userId}_${date.slice(0, 7)}`;
    const ticks = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Record<string, boolean>;
    delete ticks[`${habitId}:${date}`];
    window.localStorage.setItem(key, JSON.stringify(ticks));
  } catch {
    // Storage may be blocked; the server value is still correct.
  }
}
