'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Goal } from '../api/self-care';
import { getHabitTodayDate, useSelfCareGoals } from '../hooks/useSelfCareGoals';
import { todayTasks } from '../utils/today-tasks';

/** Small tasks: self-care goals without habits. The same data as the goal card on /insight. */
export function TodayTasksCard({ timezone }: { timezone: string }) {
  const { t } = useTranslation();
  const { goals, loading, mutating, error, toggleGoal, createNewGoal, refetch } = useSelfCareGoals();
  const [title, setTitle] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const tasks = todayTasks(goals, getHabitTodayDate(timezone), timezone);
  const done = tasks.filter((task) => task.status === 'COMPLETED').length;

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
    if (clean && await run(() => createNewGoal({ category: 'CUSTOM', title: clean }))) setTitle('');
  };

  return <section aria-labelledby="today-tasks-title" className="border-neo rounded-3xl bg-(--theme-task-surface) p-5 shadow-neo-lg sm:p-6">
    <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-3">
      <h2 id="today-tasks-title" className="font-hand text-3xl leading-tight">{t('tasks.title')}</h2>
      {tasks.length > 0 && <p className="text-sm" aria-live="polite">{t('tasks.progress', { done, total: tasks.length })}</p>}
    </div>
    {tasks.length > 0 && <div className="mb-2 h-3.5 overflow-hidden rounded-lg border-2 border-black bg-white" aria-hidden="true">
      <div className="h-full bg-(--theme-done) transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(done / tasks.length) * 100}%` }} />
    </div>}
    {loading && <p role="status">{t('common.loading')}</p>}
    {failed && <p role="alert" className="my-2 text-sm text-red-700">{failed}</p>}
    {!loading && error && !failed && goals.length === 0 && <p role="alert">{t('status.goalsError')} <button type="button" className="underline" onClick={() => void refetch()}>{t('common.retry')}</button></p>}
    {!loading && !error && tasks.length === 0 && <p>{t('tasks.empty')}</p>}
    <ul>{tasks.map((task) => <Task key={task.id} task={task} disabled={mutating} onToggle={() => void run(() => toggleGoal(task))} />)}</ul>
    <form onSubmit={(event) => void add(event)} className="mt-4 flex gap-2">
      <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} aria-label={t('tasks.newLabel')} placeholder={t('tasks.placeholder')}
        className="min-h-11 min-w-0 flex-1 rounded-[10px] border-2 border-black bg-white px-3" />
      <button type="submit" disabled={mutating || !title.trim()} className="min-h-11 cursor-pointer rounded-[10px] border-2 border-black bg-primary-container px-4 text-sm font-bold disabled:cursor-default disabled:opacity-60">{t('tasks.add')}</button>
    </form>
    <Link href="/insight" className="mt-3 inline-flex min-h-11 items-center text-sm underline">{t('tasks.manage')}</Link>
  </section>;
}

function Task({ task, disabled, onToggle }: { task: Goal; disabled: boolean; onToggle: () => void }) {
  const completed = task.status === 'COMPLETED';
  return <li className="border-b border-black/20">
    <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
      <span className="relative flex h-6 w-6 shrink-0">
        <input type="checkbox" checked={completed} disabled={disabled} onChange={onToggle}
          className="h-6 w-6 cursor-pointer appearance-none rounded-md border-2 border-black bg-white checked:bg-(--theme-done)" />
        {completed && <Check className="pointer-events-none absolute inset-1 h-4 w-4 stroke-[3.5]" aria-hidden="true" />}
      </span>
      <span className={`min-w-0 wrap-anywhere ${completed ? 'text-black/65 line-through' : ''}`}>{task.title}</span>
    </label>
  </li>;
}
