'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { NeoButton } from '@/components/ui/NeoButton';
import type { CreateLetter } from '../api/letters';
import { resolveOpenOn, type OpenChoice } from '../utils/open-date';
import { letterErrorKey } from '../utils/letter-error';
import { LetterPaper } from './LetterPaper';
import { OpenDatePicker } from './OpenDatePicker';

interface LetterFormProps {
  today: string;
  /** Rejects when the letter could not be saved; the form then keeps what was written. */
  onSave: (letter: CreateLetter) => Promise<void>;
  onShowSupport: () => void;
}

export function LetterForm({ today, onSave, onShowSupport }: LetterFormProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [choice, setChoice] = useState<OpenChoice>('halfYear');
  const [customDate, setCustomDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const hasDraft = body.trim() !== '' || title.trim() !== '';

  useEffect(() => {
    if (!hasDraft) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDraft]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const openOn = resolveOpenOn(choice, customDate, today);
    if (!body.trim()) { setError('keepsakes.errors.empty'); return; }
    if (openOn === undefined) { setError('keepsakes.dateNeeded'); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave({ title: title.trim() || undefined, body, openOn });
      // Keep what was typed while the request was running.
      setTitle((current) => current === title ? '' : current);
      setBody((current) => current === body ? '' : current);
    } catch (failure) {
      setError(letterErrorKey(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl border-2 border-black bg-white p-5 shadow-neo sm:p-8">
      <h2 className="font-space text-xl font-extrabold sm:text-2xl">{t('keepsakes.write')}</h2>
      <label htmlFor={titleId} className="flex flex-col gap-1 font-space text-sm font-bold">
        {t('keepsakes.titleLabel')}
        <input id={titleId} value={title} maxLength={100} autoComplete="off" placeholder={t('keepsakes.titlePlaceholder')}
          onChange={(event) => setTitle(event.target.value)}
          className="h-11 rounded-xl border-2 border-black bg-white px-3 font-sans text-base font-normal" />
      </label>
      <LetterPaper value={body} onChange={(value) => { setBody(value); setError(null); }} />
      <OpenDatePicker today={today} choice={choice} customDate={customDate}
        onChange={(nextChoice, nextDate) => { setChoice(nextChoice); setCustomDate(nextDate); setError(null); }} />
      {error && <p role="alert" className="text-sm font-bold text-red-700">{t(error)}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <NeoButton type="submit" disabled={saving}>{t(saving ? 'keepsakes.saving' : 'keepsakes.save')}</NeoButton>
        <button type="button" onClick={onShowSupport} className="min-h-11 text-sm font-bold underline cursor-pointer">{t('keepsakes.support')}</button>
      </div>
      <p className="text-sm text-on-surface-variant">{t('keepsakes.private')}</p>
    </form>
  );
}
