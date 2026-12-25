'use client';

import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { formatDate } from '@/lib/date/format-date';
import { addDays, addMonths, MAX_YEARS_AHEAD, OPEN_CHOICES, resolveOpenOn, type OpenChoice } from '../utils/open-date';

interface OpenDatePickerProps {
  today: string;
  choice: OpenChoice;
  customDate: string;
  onChange: (choice: OpenChoice, customDate: string) => void;
}

/** "When may this letter be opened?" */
export function OpenDatePicker({ today, choice, customDate, onChange }: OpenDatePickerProps) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const dateId = useId();
  const openOn = resolveOpenOn(choice, customDate, today);
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2 font-space text-sm font-bold">{t('keepsakes.when')}</legend>
      <div className="flex flex-wrap gap-2">
        {OPEN_CHOICES.map((item) => (
          <button key={item} type="button" aria-pressed={choice === item} onClick={() => onChange(item, customDate)}
            className={`min-h-11 rounded-xl border-2 border-black px-3 font-space text-sm font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${choice === item ? 'bg-primary-container shadow-neo-sm' : 'bg-white hover:bg-lime-100'}`}>
            {t(`keepsakes.choices.${item}`)}
          </button>
        ))}
      </div>
      {choice === 'date' && (
        <label htmlFor={dateId} className="flex flex-col gap-1 text-sm font-bold">
          {t('keepsakes.openDate')}
          <input id={dateId} type="date" value={customDate} min={addDays(today, 1)} max={addMonths(today, MAX_YEARS_AHEAD * 12)}
            onChange={(event) => onChange('date', event.target.value)}
            className="h-11 w-full max-w-52 rounded-xl border-2 border-black bg-white px-3 text-base font-normal" />
        </label>
      )}
      <p className="text-sm text-on-surface-variant">
        {openOn === null ? t('keepsakes.anytimeHint') : openOn ? t('keepsakes.dateHint', { date: formatDate(openOn, locale) }) : t('keepsakes.dateNeeded')}
      </p>
    </fieldset>
  );
}
