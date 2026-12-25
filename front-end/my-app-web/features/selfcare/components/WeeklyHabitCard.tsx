'use client';

import { useId, useState, type FormEvent } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NotificationModal } from '@/components/ui/NotificationModal';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Habit } from '../api/self-care';
import { HABIT_STATUS_LABELS } from '../constants/habit-options';
import { getHabitTodayDate, useSelfCareGoals } from '../hooks/useSelfCareGoals';
import { isScheduled, listHabits, weekOf } from '../utils/habit-week';
import { CreateHabitFromTemplateModal, type HabitTemplatePreset } from './CreateHabitFromTemplateModal';
import { HabitEditForm } from './HabitEditForm';
import { HabitMonthTable } from './HabitMonthTable';

const STARTERS = [['exercise', 'EXERCISE'], ['water', 'CUSTOM'], ['study', 'CUSTOM'], ['food', 'CUSTOM']] as const;
const newHabit = (title: string, category = 'MINDFULNESS'): HabitTemplatePreset =>
  ({ templateCode: 'CUSTOM_HABIT', category, presetTitle: title, presetTargetValue: 1, presetUnit: 'sessions', presetToolCode: null });
const iconButton = 'flex h-11 w-9 cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-50';

/** This week's habits, one row of seven days each, with the whole month on request. Ticks go straight to the self-care API. */
export function WeeklyHabitCard() {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const { goals, loading, mutating, error, toggleHabitOnDate, editHabit, removeHabit, refetch } = useSelfCareGoals();
  const [saving, setSaving] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [title, setTitle] = useState('');
  const [preset, setPreset] = useState<HabitTemplatePreset | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Habit | null>(null);
  const [month, setMonth] = useState(false);
  const monthId = useId();
  const rows = listHabits(goals);
  const tracked = rows.filter((row) => row.trackable).map((row) => row.habit);
  const doneToday = tracked.filter((habit) => habit.completedDates.includes(getHabitTodayDate(habit.timezone))).length;

  const toggle = async (habit: Habit, date: string) => {
    setSaving(`${habit.id}:${date}`);
    setSaveFailed(false);
    try {
      await toggleHabitOnDate(habit, date);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(null);
    }
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim()) setPreset(newHabit(title.trim()));
  };
  const dayName = (date: string, weekday: 'narrow' | 'short' | 'long') => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { weekday, timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));

  return <section aria-labelledby="habit-week-title" className="border-neo rounded-3xl bg-surface-card p-5 shadow-neo-lg sm:p-6">
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 id="habit-week-title" className="font-hand text-3xl leading-tight">{t('habitWeek.title')}</h2>
      {tracked.length > 0 && <p className="text-sm text-on-surface-variant" aria-live="polite">{t('habitWeek.today', { done: doneToday, total: tracked.length })}</p>}
    </div>
    {loading && <p role="status">{t('common.loading')}</p>}
    {saveFailed && <p role="alert" className="mb-3 text-sm text-red-700">{t('habitWeek.saveError')}</p>}
    {!loading && error && !saveFailed && rows.length === 0 && <p role="alert">{t('status.goalsError')} <button type="button" className="underline" onClick={() => void refetch()}>{t('common.retry')}</button></p>}
    {!loading && !error && rows.length === 0 && <>
      <p>{t('habitWeek.empty')}</p>
      <ul className="mt-3 flex flex-wrap gap-2">{STARTERS.map(([key, category]) => <li key={key}>
        <button type="button" onClick={() => setPreset(newHabit(t(`habitWeek.starters.${key}`), category))}
          className="min-h-11 cursor-pointer rounded-[10px] border-2 border-black bg-(--theme-note-1) px-3 text-sm font-bold">+ {t(`habitWeek.starters.${key}`)}</button>
      </li>)}</ul>
    </>}
    <ul>
      {rows.map(({ habit, trackable }) => {
        if (editing === habit.id) return <li key={habit.id} className="py-3">
          <HabitEditForm habit={habit} saving={mutating} onCancel={() => setEditing(null)}
            onSave={async (input) => { await editHabit(habit, input); setEditing(null); }} />
        </li>;
        const today = getHabitTodayDate(habit.timezone);
        const week = weekOf(today);
        const done = week.filter((date) => habit.completedDates.includes(date)).length;
        return <li key={habit.id} className="border-t border-black/20 pb-4 pt-1.5 first:border-0">
          <div className="flex items-center gap-1">
            <h3 className="min-w-0 flex-1 font-bold wrap-anywhere">{habit.title}</h3>
            <span className="text-right text-xs text-on-surface-variant sm:text-sm">{trackable ? t('habitWeek.count', { count: done })
              : habit.status === 'ACTIVE' ? t('habitWeek.goalPaused') : HABIT_STATUS_LABELS[habit.status] ?? habit.status}</span>
            <button type="button" className={iconButton} disabled={mutating} aria-label={t('habitWeek.edit', { title: habit.title })} onClick={() => setEditing(habit.id)}><Pencil className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className={iconButton} disabled={mutating} aria-label={t('habitWeek.remove', { title: habit.title })} onClick={() => setPendingDelete(habit)}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          {trackable && <div className="grid grid-cols-7 gap-1.5">
            {week.map((date, i) => {
              const checked = habit.completedDates.includes(date);
              const open = date <= today && (checked || isScheduled(habit, i + 1));
              return <button key={date} type="button" aria-pressed={checked} aria-label={`${habit.title}, ${dayName(date, 'long')}`}
                disabled={!open || saving !== null} onClick={() => void toggle(habit, date)}
                className={`flex h-12 min-w-0 items-center justify-center rounded-[10px] border-2 text-[13px] font-bold transition-[background-color,transform] duration-200 motion-reduce:transition-none ${
                  checked ? 'border-black bg-(--theme-done)' : open ? 'border-black bg-white' : 'border-dashed border-gray-500 text-gray-600'
                } ${open ? 'cursor-pointer active:scale-95' : ''} ${date === today ? 'shadow-neo-sm' : ''} ${saving === `${habit.id}:${date}` ? 'opacity-60' : ''}`}>
                <span className="flex flex-col items-center">{dayName(date, locale === 'en' ? 'short' : 'narrow')}{checked && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}</span>
              </button>;
            })}
          </div>}
          {habit.moodAssociation?.interpretation && <p className="mt-2 text-sm text-on-surface-variant">{habit.moodAssociation.interpretation}</p>}
        </li>;
      })}
    </ul>
    <form onSubmit={add} className="mt-3 flex gap-2">
      <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} aria-label={t('habitWeek.newLabel')} placeholder={t('habitWeek.placeholder')}
        className="min-h-11 min-w-0 flex-1 rounded-[10px] border-2 border-black bg-white px-3" />
      <button type="submit" disabled={!title.trim()} aria-label={t('habitWeek.add')} className="min-h-11 cursor-pointer rounded-[10px] border-2 border-black bg-primary-container px-4 text-sm font-bold disabled:cursor-default disabled:opacity-60">{t('tasks.add')}</button>
    </form>
    {tracked.length > 0 && <>
      <button type="button" aria-expanded={month} aria-controls={monthId} onClick={() => setMonth((value) => !value)} className="mt-2 min-h-11 cursor-pointer text-sm font-bold underline">
        {t(month ? 'habitWeek.hideMonth' : 'habitWeek.showMonth')}
      </button>
      <div id={monthId} hidden={!month}>{month && <HabitMonthTable habits={tracked} saving={saving !== null} onToggle={(habit, date) => void toggle(habit, date)} />}</div>
    </>}

    <CreateHabitFromTemplateModal isOpen={!!preset} preset={preset} onClose={() => setPreset(null)}
      onCreated={() => { setPreset(null); setTitle(''); void refetch(); }} />
    <NotificationModal isOpen={!!pendingDelete} onClose={() => setPendingDelete(null)} type="danger"
      title={t('habitWeek.removeTitle')} description={t('habitWeek.removeBody', { title: pendingDelete?.title ?? '' })}
      confirmLabel={t('selfcare.removeConfirm')} cancelLabel={t('selfcare.keep')}
      onConfirm={async () => {
        if (!pendingDelete) return;
        try { await removeHabit(pendingDelete.id); } catch { return false; }
      }} />
  </section>;
}
