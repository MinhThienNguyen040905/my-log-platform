'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Win } from '../api/wins';

/** One small win at a time, starting from a random one. */
export function WinNote({ wins }: { wins: Win[] }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const [start] = useState(() => Math.random());
  const [step, setStep] = useState(0);
  const win = wins[(Math.floor(start * wins.length) + step) % wins.length];
  return (
    <section aria-label={t('keepsakes.wins.noteTitle')} className="flex flex-col gap-2">
      <h4 className="font-space text-sm font-extrabold">{t('keepsakes.wins.noteTitle')}</h4>
      <div aria-live="polite" className="rounded-2xl border-2 border-black bg-white p-4">
        <p className="whitespace-pre-wrap break-words text-base">{win.text}</p>
        <p className="mt-1 text-sm text-on-surface-variant">{formatDate(win.occurredOn, locale)}{win.source === 'JOURNAL' && ` · ${t('keepsakes.wins.journal.label')}`}</p>
      </div>
      {wins.length > 1 && <button type="button" className="min-h-11 self-start text-sm font-bold underline cursor-pointer" onClick={() => setStep(step + 1)}>{t('keepsakes.wins.another')}</button>}
    </section>
  );
}
