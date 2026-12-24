'use client';

import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useJournal } from '@/features/journal';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Habit } from '../api/self-care';
import { getHabitTodayDate, useSelfCareGoals } from '../hooks/useSelfCareGoals';
import { activeHabits, forgetLocalTick, isScheduled, weekOf } from '../utils/habit-week';
import { CreateHabitFromTemplateModal } from './CreateHabitFromTemplateModal';

const NEW_HABIT = { templateCode: 'CUSTOM_HABIT', category: 'MINDFULNESS', presetTitle: '', presetTargetValue: 1, presetUnit: 'sessions', presetToolCode: null };

/** This week's habits, one row of seven days each. Ticks go straight to the self-care API. */
export function WeeklyHabitCard() {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const { userId } = useJournal();
  const { goals, loading, error, toggleHabitOnDate, refetch } = useSelfCareGoals();
  const [saving, setSaving] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const habits = activeHabits(goals);

  const toggle = async (habit: Habit, date: string) => {
    setSaving(`${habit.id}:${date}`);
    setSaveFailed(false);
    try {
      await toggleHabitOnDate(habit, date);
      forgetLocalTick(userId, habit.id, date);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(null);
    }
  };
  const dayName = (date: string, weekday: 'short' | 'long') => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { weekday, timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));

  return <section aria-labelledby="habit-week-title" className="border-neo rounded-3xl bg-surface-card p-5 shadow-neo-lg sm:p-6">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="habit-week-title" className="font-hand text-3xl leading-tight">{t('habitWeek.title')}</h2>
      <button type="button" onClick={() => setCreating(true)} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[10px] border-2 border-black bg-primary-container px-4 text-sm font-bold">
        <Plus className="h-4 w-4" aria-hidden="true" />{t('habitWeek.add')}
      </button>
    </div>
    {loading && <p role="status">{t('common.loading')}</p>}
    {saveFailed && <p role="alert" className="mb-3 text-sm text-red-700">{t('habitWeek.saveError')}</p>}
    {!loading && error && !saveFailed && habits.length === 0 && <p role="alert">{t('status.goalsError')} <button type="button" className="underline" onClick={() => void refetch()}>{t('common.retry')}</button></p>}
    {!loading && !error && habits.length === 0 && <p>{t('habitWeek.empty')}</p>}
    <ul>
      {habits.map((habit) => {
        const today = getHabitTodayDate(habit.timezone);
        const week = weekOf(today);
        const done = week.filter((date) => habit.completedDates.includes(date)).length;
        return <li key={habit.id} className="border-t border-black/20 py-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="min-w-0 font-bold wrap-anywhere">{habit.title}</h3>
            <span className="shrink-0 text-sm text-on-surface-variant">{t('habitWeek.count', { count: done })}</span>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {week.map((date, i) => {
              const checked = habit.completedDates.includes(date);
              const open = date <= today && (checked || isScheduled(habit, i + 1));
              return <button key={date} type="button" aria-pressed={checked} aria-label={`${habit.title}, ${dayName(date, 'long')}`}
                disabled={!open || saving !== null} onClick={() => void toggle(habit, date)}
                className={`flex h-12 min-w-0 flex-col items-center justify-center rounded-[10px] border-2 text-xs font-bold transition-[background-color,transform] duration-200 motion-reduce:transition-none ${
                  checked ? 'border-black bg-(--theme-done)' : open ? 'border-black bg-white' : 'border-dashed border-gray-500 text-gray-600'
                } ${open ? 'cursor-pointer active:scale-95' : ''} ${date === today ? 'shadow-neo-sm' : ''} ${saving === `${habit.id}:${date}` ? 'opacity-60' : ''}`}>
                {dayName(date, 'short')}{checked && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
              </button>;
            })}
          </div>
        </li>;
      })}
    </ul>
    <CreateHabitFromTemplateModal isOpen={creating} preset={NEW_HABIT} onClose={() => setCreating(false)}
      onCreated={() => { setCreating(false); void refetch(); }} />
  </section>;
}
