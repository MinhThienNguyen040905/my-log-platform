'use client';

import { useTranslation } from 'react-i18next';
import { useSelfCareGoals } from '../hooks/useSelfCareGoals';
import { weekOf } from '../utils/habit-week';

/**
 * Habits ticked in the week starting `monday`, read from the live self-care data (reports do not store habits).
 * Only habits with at least one tick appear: the API does not say when a habit was created, so "0 days" could be wrong.
 */
export function HabitWeekSummary({ monday }: { monday: string }) {
  const { t } = useTranslation();
  const { goals, loading, error } = useSelfCareGoals();
  const week = weekOf(monday);
  const rows = goals.flatMap((goal) => goal.habits ?? [])
    .map((habit) => ({ habit, done: week.filter((date) => habit.completedDates.includes(date)).length }))
    .filter((row) => row.done > 0);
  if (loading) return <p className="text-sm">{t('common.loading')}</p>;
  if (error && goals.length === 0) return <p className="text-sm">{t('status.goalsError')}</p>;
  if (rows.length === 0) return <p className="text-sm">{t('habitWeek.noneThatWeek')}</p>;
  return <ul className="flex flex-col gap-2 text-sm">
    {rows.map(({ habit, done }) => <li key={habit.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span className="min-w-0 font-bold wrap-anywhere">{habit.title}</span>
      <span className="flex items-center gap-1">
        {week.map((date) => <i key={date} aria-hidden="true" className={`h-4 w-4 rounded border-[1.5px] border-black ${habit.completedDates.includes(date) ? 'bg-(--theme-done)' : 'bg-white'}`} />)}
        <span className="ml-1.5 whitespace-nowrap">{t('habitWeek.days', { count: done })}</span>
      </span>
    </li>)}
  </ul>;
}
