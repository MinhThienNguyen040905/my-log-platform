'use client';

import Link from 'next/link';
import { Mail, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLetters } from '../hooks/useLetters';

/** Small note on the overview when a letter's date has come. Stays silent when loading fails. */
export function LetterDueCard() {
  const { t } = useTranslation();
  const { letters, dismissCard } = useLetters();
  const due = letters.data?.find((letter) => letter.showDueCard && !(dismissCard.isPending && dismissCard.variables === letter.id));
  if (!due) return null;
  return (
    <aside aria-label={t('keepsakes.dueTitle')} className="flex items-center gap-3 rounded-2xl border-2 border-black bg-secondary-fixed p-3 pl-4">
      <Mail className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm break-words">
        <span className="font-bold">{t('keepsakes.dueTitle')}</span>{due.title ? ` ${due.title}` : ''}{' '}
        <Link href="/keepsakes" className="font-bold underline">{t('keepsakes.dueOpen')}</Link>
      </p>
      <button type="button" aria-label={t('keepsakes.dueDismiss')} onClick={() => dismissCard.mutate(due.id)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-white/60 cursor-pointer focus-visible:outline-2 focus-visible:outline-black">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
