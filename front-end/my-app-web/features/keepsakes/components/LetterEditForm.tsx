'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { NeoButton } from '@/components/ui/NeoButton';
import type { LetterSummary, UpdateLetter } from '../api/letters';
import { resolveOpenOn, type OpenChoice } from '../utils/open-date';
import { LetterPaper } from './LetterPaper';
import { OpenDatePicker } from './OpenDatePicker';

interface LetterEditFormProps {
  letter: LetterSummary;
  body: string | null;
  today: string;
  busy: boolean;
  onSave: (input: UpdateLetter) => void;
  onCancel: () => void;
}

/** A closed letter lets you change its title and date; an open one its title and text. */
export function LetterEditForm({ letter, body, today, busy, onSave, onCancel }: LetterEditFormProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const [title, setTitle] = useState(letter.title ?? '');
  const [text, setText] = useState(body ?? '');
  const [choice, setChoice] = useState<OpenChoice>(letter.openOn ? 'date' : 'anytime');
  const [customDate, setCustomDate] = useState(letter.openOn ?? '');
  const isOpen = body !== null;
  // A letter that is already due keeps its date when only the title changes.
  const sameDate = choice === (letter.openOn ? 'date' : 'anytime') && customDate === (letter.openOn ?? '');
  const openOn = sameDate ? letter.openOn : resolveOpenOn(choice, customDate, today);
  const valid = isOpen ? text.trim() !== '' : openOn !== undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;
    if (isOpen) onSave({ title: title.trim(), body: text });
    else if (sameDate) onSave({ title: title.trim() });
    else onSave(openOn ? { title: title.trim(), openOn } : { title: title.trim(), anytime: true });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label htmlFor={titleId} className="flex flex-col gap-1 font-space text-sm font-bold">
        {t('keepsakes.titleLabel')}
        <input id={titleId} value={title} maxLength={100} autoComplete="off" onChange={(event) => setTitle(event.target.value)}
          className="h-11 min-w-0 rounded-xl border-2 border-black bg-white px-3 font-sans text-base font-normal" />
      </label>
      {isOpen ? <LetterPaper value={text} onChange={setText} />
        : <OpenDatePicker today={today} choice={choice} customDate={customDate}
            onChange={(nextChoice, nextDate) => { setChoice(nextChoice); setCustomDate(nextDate); }} />}
      <div className="flex flex-wrap gap-2">
        <NeoButton type="submit" size="sm" disabled={!valid || busy} className="min-h-11 disabled:opacity-50">{t('common.save')}</NeoButton>
        <NeoButton type="button" size="sm" variant="outline" className="min-h-11" onClick={onCancel}>{t('common.cancel')}</NeoButton>
      </div>
    </form>
  );
}
