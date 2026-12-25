'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Win, WinInput } from '../api/wins';
import { winErrorKey } from '../utils/win-error';
import { Confirm, PLAIN_BUTTON } from './Confirm';
import { WinForm } from './WinForm';

interface WinItemProps {
  win: Win;
  today: string;
  onUpdate: (input: WinInput) => Promise<void>;
  onDelete: () => Promise<void>;
}

export function WinItem({ win, today, onUpdate, onDelete }: WinItemProps) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const [mode, setMode] = useState<'idle' | 'edit' | 'delete'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (failure) {
      setError(winErrorKey(failure));
      setBusy(false);
      setMode('idle');
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-2xl border-2 border-black bg-white p-4 sm:p-5">
      {mode === 'edit' ? (
        <WinForm win={win} today={today} onCancel={() => setMode('idle')} onSave={async (input) => { await onUpdate(input); setMode('idle'); }} />
      ) : <>
        <p className="flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">{formatDate(win.occurredOn, locale)}
          {win.source === 'JOURNAL' && <span className="rounded-md border border-black bg-secondary-fixed px-2 py-0.5 text-xs font-bold text-black">{t('keepsakes.wins.journal.label')}</span>}</p>
        <p className="whitespace-pre-wrap break-words text-base">{win.text}</p>
        {mode === 'delete'
          ? <Confirm question={t(win.source === 'JOURNAL' ? 'keepsakes.wins.journal.deleteQuestion' : 'keepsakes.wins.deleteQuestion')} yes={t('keepsakes.delete')} no={t('keepsakes.keep')} busy={busy} onYes={remove} onNo={() => setMode('idle')} />
          : <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={PLAIN_BUTTON} onClick={() => setMode('edit')}>{t('keepsakes.wins.edit')}</button>
              <button type="button" className={PLAIN_BUTTON} onClick={() => setMode('delete')}>{t('keepsakes.delete')}</button>
              {win.journalEntryId && <Link href={`/journal-editor?id=${win.journalEntryId}`} className="inline-flex min-h-11 items-center px-2 text-sm font-bold underline">{t('keepsakes.wins.openEntry')}</Link>}
            </div>}
      </>}
      {error && <p role="alert" className="text-sm font-bold text-red-700">{t(error)}</p>}
    </li>
  );
}
