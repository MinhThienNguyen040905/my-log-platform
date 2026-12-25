'use client';

import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Habit } from '../api/self-care';
import { getHabitTodayDate } from '../hooks/useSelfCareGoals';
import { isScheduled, monthOf } from '../utils/habit-week';

/** The current month, one row per habit. Same server data and same `onToggle` as the week above it. */
export function HabitMonthTable({ habits, saving, onToggle }: {
  habits: Habit[]; saving: boolean; onToggle: (habit: Habit, date: string) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const language = locale === 'en' ? 'en-US' : 'vi-VN';
  const today = getHabitTodayDate(habits[0]?.timezone);
  const days = monthOf(today);
  const at = (date: string) => new Date(`${date}T00:00:00Z`);
  const month = new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' }).format(at(today));
  const weekday = new Intl.DateTimeFormat(language, { weekday: locale === 'en' ? 'short' : 'narrow', timeZone: 'UTC' });

  const area = useRef<HTMLDivElement>(null);
  const todayCell = useRef<HTMLTableCellElement>(null);
  const nameCell = useRef<HTMLTableCellElement>(null);
  useEffect(() => {
    // Open with today in view, a few days of context before it.
    if (!area.current || !todayCell.current) return;
    area.current.scrollLeft = Math.max(0, todayCell.current.offsetLeft - (nameCell.current?.offsetWidth ?? 0) - todayCell.current.offsetWidth * 3);
  }, []);

  return <div ref={area} role="region" aria-label={t('habitWeek.monthRegion', { month })} tabIndex={0}
    className="mt-4 overflow-x-auto border-2 border-black bg-white pb-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-black">
    <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
      <thead>
        <tr className="bg-(--theme-table-head)">
          <th ref={nameCell} className="sticky left-0 z-20 w-32 min-w-32 border-b-2 border-r-2 border-black bg-(--theme-table-head) px-3 py-2 text-left font-hand text-lg font-normal first-letter:uppercase sm:w-44 sm:min-w-44">{month}</th>
          {days.map((date) => <th key={date} ref={date === today ? todayCell : undefined} aria-current={date === today ? 'date' : undefined}
            className={`min-w-10 border-b-2 border-r border-black border-r-black/30 px-1 py-1.5 text-center ${date === today ? 'bg-primary-container' : ''}`}>
            <span className="block font-semibold">{weekday.format(at(date))}</span>
            <span className="block text-sm font-extrabold">{Number(date.slice(8))}</span>
          </th>)}
        </tr>
      </thead>
      <tbody>{habits.map((habit) => <tr key={habit.id}>
        <th scope="row" className="sticky left-0 z-10 border-b border-r-2 border-black border-b-black/30 bg-white px-3 py-2 text-left text-sm font-semibold wrap-anywhere">{habit.title}</th>
        {days.map((date) => {
          const checked = habit.completedDates.includes(date);
          const open = date <= getHabitTodayDate(habit.timezone) && (checked || isScheduled(habit, at(date).getUTCDay() || 7));
          return <td key={date} className="border-b border-r border-black/30 p-0 text-center">
            <button type="button" aria-pressed={checked} aria-label={t('habitWeek.dayLabel', { title: habit.title, day: Number(date.slice(8)) })}
              disabled={!open || saving} onClick={() => onToggle(habit, date)} className="flex h-11 w-full items-center justify-center enabled:cursor-pointer">
              <span className={`flex h-6 w-6 items-center justify-center rounded-md border-2 ${checked ? 'border-black bg-(--theme-done)' : open ? 'border-black bg-white' : 'border-dashed border-gray-400'}`}>
                {checked && <Check className="h-4 w-4 stroke-[3]" aria-hidden="true" />}
              </span>
            </button>
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}
