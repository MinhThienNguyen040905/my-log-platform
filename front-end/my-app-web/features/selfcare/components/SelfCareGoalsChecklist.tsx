'use client';

import { useState, type FormEvent } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NotificationModal } from '@/components/ui/NotificationModal';
import type { Goal } from '../api/self-care';
import { GOAL_CATEGORY_LABELS, GOAL_STATUS_LABELS } from '../constants/habit-options';
import { useSelfCareGoals } from '../hooks/useSelfCareGoals';
import { GoalEditForm } from './GoalEditForm';

const iconButton = 'flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-50';

/** Goals as a checklist with a quick add. Habits are created, edited and tracked in WeeklyHabitCard. */
export function SelfCareGoalsChecklist() {
  const { t } = useTranslation();
  const { goals, loading, mutating, error, toggleGoal, createNewGoal, editGoal, removeGoal, refetch } = useSelfCareGoals();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('CUSTOM');
  const [failed, setFailed] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Goal | null>(null);
  const done = goals.filter((goal) => goal.status === 'COMPLETED').length;
  const habitCount = pendingDelete?.habits?.length ?? 0;

  const run = async (action: () => Promise<unknown>) => {
    setFailed(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setFailed(cause instanceof Error ? cause.message : t('tasks.saveError'));
      return false;
    }
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (clean && await run(() => createNewGoal({ category, title: clean }))) {
      setTitle('');
      setCategory('CUSTOM');
    }
  };

  return <section aria-labelledby="goals-title" className="border-neo rounded-3xl bg-(--theme-task-surface) p-5 shadow-neo-lg sm:p-6">
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 id="goals-title" className="font-hand text-3xl leading-tight">{t('tasks.title')}</h2>
      {goals.length > 0 && <p className="text-sm" aria-live="polite">{t('tasks.progress', { done, total: goals.length })}</p>}
    </div>
    {goals.length > 0 && <div className="mb-2 h-3.5 overflow-hidden rounded-lg border-2 border-black bg-white" aria-hidden="true">
      <div className="h-full bg-(--theme-done) transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(done / goals.length) * 100}%` }} />
    </div>}
    {loading && <p role="status">{t('status.loadingGoals')}</p>}
    {failed && <p role="alert" className="my-2 text-sm text-red-700">{failed}</p>}
    {!loading && error && !failed && goals.length === 0 && <p role="alert">{t('status.goalsError')} <button type="button" className="underline" onClick={() => void refetch()}>{t('common.retry')}</button></p>}
    {!loading && !error && goals.length === 0 && <p>{t('tasks.empty')}</p>}
    <ul>{goals.map((goal) => {
      if (editing === goal.id) return <li key={goal.id} className="py-3">
        <GoalEditForm goal={goal} saving={mutating} onCancel={() => setEditing(null)}
          onSave={async (input) => { await editGoal(goal, input); setEditing(null); }} />
      </li>;
      const completed = goal.status === 'COMPLETED';
      const habits = goal.habits?.length ?? 0;
      return <li key={goal.id} className="flex items-center border-b border-black/20">
        <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 font-semibold">
          <span className="relative flex h-6 w-6 shrink-0">
            <input type="checkbox" checked={completed} disabled={mutating} onChange={() => void run(() => toggleGoal(goal))} aria-label={goal.title}
              className="h-6 w-6 cursor-pointer appearance-none rounded-md border-2 border-black bg-white checked:bg-(--theme-done)" />
            {completed && <Check className="pointer-events-none absolute inset-1 h-4 w-4 stroke-[3.5]" aria-hidden="true" />}
          </span>
          <span className="min-w-0 wrap-anywhere">
            <span className={completed ? 'text-black/65 line-through' : ''}>{goal.title}</span>
            {goal.status !== 'ACTIVE' && !completed && <span className="ml-2 rounded border border-black bg-white px-1.5 text-xs">{GOAL_STATUS_LABELS[goal.status] ?? goal.status}</span>}
            {goal.description && <span className="block text-sm font-normal text-gray-700">{goal.description}</span>}
            {habits > 0 && <span className="block text-sm font-normal text-gray-700">{t('tasks.habits', { count: habits })}</span>}
          </span>
        </label>
        <button type="button" className={iconButton} disabled={mutating} aria-label={t('tasks.edit', { title: goal.title })} onClick={() => setEditing(goal.id)}><Pencil className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={iconButton} disabled={mutating} aria-label={t('tasks.remove', { title: goal.title })} onClick={() => setPendingDelete(goal)}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
      </li>;
    })}</ul>
    <form onSubmit={(event) => void add(event)} className="mt-4 flex flex-wrap gap-2">
      <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} aria-label={t('tasks.newLabel')} placeholder={t('tasks.placeholder')}
        className="min-h-11 min-w-0 flex-1 rounded-[10px] border-2 border-black bg-white px-3" />
      <button type="submit" disabled={mutating || !title.trim()} className="min-h-11 cursor-pointer rounded-[10px] border-2 border-black bg-primary-container px-4 text-sm font-bold disabled:cursor-default disabled:opacity-60">{t('tasks.add')}</button>
      {title.trim() && <label className="flex w-full flex-wrap items-center gap-2 text-sm font-bold">{t('tasks.category')}
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="min-h-11 min-w-0 rounded-[10px] border-2 border-black bg-white px-2 font-normal">
          {Object.entries(GOAL_CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
    </form>
    <NotificationModal isOpen={!!pendingDelete} onClose={() => setPendingDelete(null)} type="danger" title={t('tasks.removeTitle')}
      description={t(habitCount > 0 ? 'tasks.removeWithHabits' : 'tasks.removeBody', { title: pendingDelete?.title ?? '', habits: habitCount })}
      confirmLabel={t('selfcare.removeConfirm')} cancelLabel={t('selfcare.keep')}
      onConfirm={async () => {
        if (!pendingDelete) return;
        try { await removeGoal(pendingDelete.id); } catch { return false; }
      }} />
  </section>;
}
