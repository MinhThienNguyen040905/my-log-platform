import type { Goal } from '../api/self-care';

const localDate = (instant: string, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));

/**
 * Open goals that have started, then the ones finished today. Goals with habits are left out: completing one
 * would stop its habits from being ticked.
 */
export function todayTasks(goals: Goal[], today: string, timeZone: string): Goal[] {
  const simple = goals.filter((goal) => (goal.habits ?? []).length === 0);
  return [
    ...simple.filter((goal) => goal.status === 'ACTIVE' && (!goal.startDate || goal.startDate <= today)),
    ...simple.filter((goal) => goal.status === 'COMPLETED' && localDate(goal.updatedAt, timeZone) === today),
  ];
}
