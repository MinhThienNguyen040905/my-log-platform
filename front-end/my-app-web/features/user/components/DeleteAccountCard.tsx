'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { UserX, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { rememberDeletionNotice } from '@/features/auth/deletion-notice';
import { AccountApiError, requestAccountDeletion } from '../api/client';
import { clearLocalJournalData } from '../utils/local-data';

const REASONS: Record<string, string> = {
  PASSWORD_INCORRECT: 'deleteAccount.wrongPassword',
  RECENT_LOGIN_REQUIRED: 'deleteAccount.recentLogin',
  LAST_ADMIN: 'deleteAccount.lastAdmin',
};

/**
 * Closes the account now; the backend deletes it seven days later unless the user signs in again (UC-23). Confirmed
 * like "start over": a checkbox, a typed phrase and the password (or a recent sign-in for Google accounts).
 */
export function DeleteAccountCard({ userId, hasPassword }: { userId: string; hasPassword: boolean }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const removal = useMutation({
    mutationFn: () => requestAccountDeletion(hasPassword ? password : null),
    onSuccess: ({ scheduledFor }) => {
      clearLocalJournalData(userId);
      rememberDeletionNotice(scheduledFor);
      // A full load drops every cached list and in-memory journal state; the sign-in page then shows the date.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/auth/login');
    },
  });

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const busy = removal.isPending || removal.isSuccess;
  const close = () => {
    if (busy) return;
    setOpen(false); setUnderstood(false); setPhrase(''); setPassword(''); removal.reset();
  };
  const confirmPhrase = t('deleteAccount.phrase');
  // "XOÁ" and "XÓA" are the same word typed by different Vietnamese keyboards.
  const typed = phrase.trim().normalize('NFC').toUpperCase().replace('XOÁ', 'XÓA');
  const ready = understood && typed === confirmPhrase && (!hasPassword || password.length > 0);
  const error = removal.error;
  const errorText = error instanceof AccountApiError
    ? (error.detail && REASONS[error.detail] ? t(REASONS[error.detail]) : error.status === 409 ? t('deleteAccount.already') : error.message)
    : t('deleteAccount.failed');

  return (
    <section aria-labelledby="delete-account-title" className="bg-white border-2 border-red-300 rounded-2xl p-5 sm:p-6 shadow-neo-sm flex flex-col gap-4">
      <div>
        <h3 id="delete-account-title" className="font-space text-base font-extrabold flex items-center gap-2">
          <UserX className="w-4 h-4 text-red-700" aria-hidden="true" />
          {t('deleteAccount.title')}
        </h3>
        <p className="mt-1 text-sm text-gray-700">{t('deleteAccount.description')}</p>
      </div>
      <button type="button" onClick={() => setOpen(true)} data-testid="delete-account-open"
        className="self-start inline-flex items-center gap-2 rounded-xl border-2 border-red-700 bg-white px-4 py-2 font-space text-sm font-extrabold text-red-700 hover:bg-red-50 cursor-pointer">
        <UserX className="w-4 h-4" aria-hidden="true" />
        {t('deleteAccount.title')}
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="delete-account-dialog-title"
        onClose={close}
        onCancel={(event) => { if (busy) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-3xl border-[2.5px] border-black bg-white p-0 shadow-neo-lg backdrop:bg-black/40"
      >
        <form className="flex flex-col gap-4 p-6" onSubmit={(event) => { event.preventDefault(); if (ready && !busy) removal.mutate(); }}>
          <div className="flex items-start justify-between gap-3">
            <h2 id="delete-account-dialog-title" className="font-space text-lg font-extrabold">{t('deleteAccount.dialogTitle')}</h2>
            <button type="button" onClick={close} aria-label={t('deleteAccount.close')} disabled={busy}
              className="shrink-0 rounded-full border-2 border-black p-1.5 hover:bg-paper-warm cursor-pointer disabled:opacity-40">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <ul className="list-disc pl-5 text-sm text-gray-800 space-y-1">
            <li>{t('deleteAccount.stepNow')}</li>
            <li>{t('deleteAccount.stepCancel')}</li>
            <li>{t('deleteAccount.stepAfter')}</li>
          </ul>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 accent-red-700" />
            <span>{t('deleteAccount.understood')}</span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('deleteAccount.typePhrase')} <strong className="font-space">{confirmPhrase}</strong></span>
            <input value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" aria-label={t('deleteAccount.phraseLabel')}
              className="rounded-xl border-2 border-black bg-paper-warm/30 px-3 py-2 font-space text-sm font-bold focus:bg-white focus:outline-none" />
          </label>
          {hasPassword ? (
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('deleteAccount.password')}</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"
                className="rounded-xl border-2 border-black bg-paper-warm/30 px-3 py-2 text-sm focus:bg-white focus:outline-none" />
            </label>
          ) : <p className="text-xs text-gray-600">{t('deleteAccount.googleHint')}</p>}
          {removal.isError && <p role="alert" className="text-sm font-bold text-red-700">{errorText}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={close} disabled={busy}
              className="rounded-xl border-2 border-black bg-white px-4 py-2 font-space text-sm font-bold cursor-pointer hover:bg-paper-warm disabled:opacity-50">
              {t('deleteAccount.keep')}
            </button>
            <button type="submit" disabled={!ready || busy}
              className="rounded-xl border-2 border-black bg-red-700 px-4 py-2 font-space text-sm font-extrabold text-white shadow-neo-xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? t('deleteAccount.sending') : t('deleteAccount.submit')}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
