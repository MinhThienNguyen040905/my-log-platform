'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { LetterSummary, UpdateLetter } from '../api/letters';
import { letterErrorKey } from '../utils/letter-error';
import { Envelope } from './Envelope';
import { LetterEditForm } from './LetterEditForm';

interface LetterCardProps {
  letter: LetterSummary;
  /** The text while the letter lies open on screen, otherwise null. */
  body: string | null;
  today: string;
  onOpen: (early: boolean) => Promise<void>;
  onFold: () => void;
  onUpdate: (input: UpdateLetter) => Promise<void>;
  onDelete: () => Promise<void>;
}

const BUTTON = 'min-h-11 rounded-xl border-2 border-black px-3 font-space text-sm font-bold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black';
const PLAIN = `${BUTTON} bg-white hover:bg-paper-warm`;
const MAIN = `${BUTTON} bg-primary-container shadow-neo-sm`;

export function LetterCard({ letter, body, today, onOpen, onFold, onUpdate, onDelete }: LetterCardProps) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const [mode, setMode] = useState<'idle' | 'early' | 'delete' | 'edit'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opened = letter.state === 'OPENED';

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setMode('idle');
    } catch (failure) {
      setError(letterErrorKey(failure));
    } finally {
      setBusy(false);
    }
  };

  const status = opened ? t('keepsakes.status.opened')
    : !letter.openOn ? t('keepsakes.status.anytime')
    : letter.state === 'READY' ? t('keepsakes.status.ready')
    : t('keepsakes.status.sealed', { date: formatDate(letter.openOn, locale) });

  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border-2 border-black bg-white">
      {body === null && <Envelope />}
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <h3 className="font-space text-base font-extrabold break-words">{letter.title ?? t('keepsakes.untitled')}</h3>
        {mode === 'edit' ? (
          <LetterEditForm letter={letter} body={body} today={today} busy={busy}
            onCancel={() => { setMode('idle'); setError(null); }} onSave={(input) => run(() => onUpdate(input))} />
        ) : <>
          {body !== null && <p className="whitespace-pre-wrap break-words font-hand text-xl leading-8">{body}</p>}
          <p className="text-sm text-on-surface-variant">{status}</p>
          {mode === 'early' && letter.openOn && (
            <Confirm question={t('keepsakes.earlyQuestion', { date: formatDate(letter.openOn, locale) })} yes={t('keepsakes.openAnyway')} no={t('keepsakes.keepClosed')}
              busy={busy} onYes={() => run(() => onOpen(true))} onNo={() => setMode('idle')} />
          )}
          {mode === 'delete' && (
            <Confirm question={t('keepsakes.deleteQuestion')} yes={t('keepsakes.delete')} no={t('keepsakes.keep')}
              busy={busy} onYes={() => run(onDelete)} onNo={() => setMode('idle')} />
          )}
          {mode === 'idle' && (
            <div className="mt-auto flex flex-wrap gap-2">
              {body !== null ? <button type="button" className={PLAIN} onClick={onFold}>{t('keepsakes.fold')}</button>
                : letter.state === 'SEALED' ? <button type="button" className={PLAIN} onClick={() => setMode('early')}>{t('keepsakes.openEarly')}</button>
                : <button type="button" className={opened ? PLAIN : MAIN} disabled={busy} onClick={() => run(() => onOpen(false))}>{t(opened ? 'keepsakes.readAgain' : 'keepsakes.open')}</button>}
              {(!opened || body !== null) && <button type="button" className={PLAIN} onClick={() => setMode('edit')}>{t(opened ? 'keepsakes.edit' : 'keepsakes.changeDate')}</button>}
              <button type="button" className={PLAIN} onClick={() => setMode('delete')}>{t('keepsakes.delete')}</button>
            </div>
          )}
        </>}
        {error && <p role="alert" className="text-sm font-bold text-red-700">{t(error)}</p>}
      </div>
    </li>
  );
}

function Confirm({ question, yes, no, busy, onYes, onNo }: {
  question: string; yes: string; no: string; busy: boolean; onYes: () => void; onNo: () => void;
}) {
  return (
    <div className="mt-auto flex flex-col gap-2">
      <p className="text-sm">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={PLAIN} disabled={busy} onClick={onYes}>{yes}</button>
        <button type="button" autoFocus className={MAIN} disabled={busy} onClick={onNo}>{no}</button>
      </div>
    </div>
  );
}
