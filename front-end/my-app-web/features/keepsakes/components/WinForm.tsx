'use client';

import { useId, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { NeoButton } from '@/components/ui/NeoButton';
import { getRecentEntries, useJournal } from '@/features/journal';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Win, WinInput } from '../api/wins';
import { winErrorKey } from '../utils/win-error';

const MAX_TEXT = 500;
const RECENT_ENTRIES = 20;

interface WinFormProps {
  today: string;
  /** The note being edited; without it the form adds a new one and clears itself after saving. */
  win?: Win;
  /** Rejects when saving failed; the form then keeps what was written. */
  onSave: (input: WinInput) => Promise<void>;
  onCancel?: () => void;
}

export function WinForm({ today, win, onSave, onCancel }: WinFormProps) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const { userId } = useJournal();
  const id = useId();
  const [text, setText] = useState(win?.text ?? '');
  const [day, setDay] = useState(win?.occurredOn ?? today);
  const [entryId, setEntryId] = useState(win?.journalEntryId ?? '');
  const [linking, setLinking] = useState(!!win?.journalEntryId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entries = useQuery({
    queryKey: ['journal', userId, 'recent', RECENT_ENTRIES], queryFn: () => getRecentEntries(RECENT_ENTRIES), enabled: linking,
  });
  const olderLink = entryId && entries.isSuccess && !entries.data.some((entry) => entry.id === entryId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!text.trim()) { setError('keepsakes.wins.errors.empty'); return; }
    if (!day || day > today) { setError('keepsakes.wins.errors.day'); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave({ text, occurredOn: day, journalEntryId: entryId || null });
      if (!win) {
        // Keep what was typed while the request was running.
        setText((current) => current === text ? '' : current);
        setDay(today);
        setEntryId('');
        setLinking(false);
      }
    } catch (failure) {
      setError(winErrorKey(failure));
    } finally {
      setSaving(false);
    }
  };

  const field = 'h-11 w-full min-w-0 rounded-xl border-2 border-black bg-white px-3 font-sans text-base font-normal';
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <label htmlFor={`${id}-text`} className="flex flex-col gap-1 font-space text-sm font-bold">
        {t('keepsakes.wins.textLabel')}
        <textarea id={`${id}-text`} value={text} rows={3} maxLength={MAX_TEXT} placeholder={t('keepsakes.wins.placeholder')}
          onChange={(event) => { setText(event.target.value); setError(null); }}
          className="resize-y rounded-xl border-2 border-black bg-white p-3 font-sans text-base font-normal" />
      </label>
      <div className="flex flex-wrap items-end gap-4">
        <label htmlFor={`${id}-day`} className="flex w-44 flex-col gap-1 font-space text-sm font-bold">
          {t('keepsakes.wins.day')}
          <input id={`${id}-day`} type="date" value={day} max={today} className={field}
            onChange={(event) => { setDay(event.target.value); setError(null); }} />
        </label>
        {!linking && <button type="button" className="min-h-11 text-sm font-bold underline cursor-pointer" onClick={() => setLinking(true)}>{t('keepsakes.wins.link')}</button>}
        {linking && (
          <label htmlFor={`${id}-entry`} className="flex min-w-0 flex-1 basis-56 flex-col gap-1 font-space text-sm font-bold">
            {t('keepsakes.wins.entry')}
            <select id={`${id}-entry`} value={entryId} className={field} onChange={(event) => setEntryId(event.target.value)}>
              <option value="">{t(entries.isPending ? 'common.loading' : 'keepsakes.wins.noEntry')}</option>
              {(olderLink || (entryId && !entries.data)) && <option value={entryId}>{t('keepsakes.wins.currentEntry')}</option>}
              {entries.data?.map((entry) => (
                <option key={entry.id} value={entry.id}>{`${formatDate(entry.date, locale)}: ${entry.title || t('keepsakes.wins.untitledEntry')}`}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {linking && entries.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.wins.errors.entries')}{' '}
        <button type="button" className="underline cursor-pointer" onClick={() => void entries.refetch()}>{t('common.retry')}</button></p>}
      {error && <p role="alert" className="text-sm font-bold text-red-700">{t(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <NeoButton type="submit" size={win ? 'sm' : 'md'} disabled={saving} className="min-h-11 disabled:opacity-50">{t(win ? 'common.save' : 'keepsakes.wins.add')}</NeoButton>
        {onCancel && <NeoButton type="button" size="sm" variant="outline" className="min-h-11" onClick={onCancel}>{t('common.cancel')}</NeoButton>}
      </div>
    </form>
  );
}
