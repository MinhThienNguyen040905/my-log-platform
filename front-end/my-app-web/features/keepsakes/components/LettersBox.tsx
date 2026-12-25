'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SafetyModal, useJournal } from '@/features/journal';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { getKeepsakePreferences, saveKeepsakePreferences, type LetterResult } from '../api/letters';
import { useLetters } from '../hooks/useLetters';
import { LetterCard } from './LetterCard';
import { LetterForm } from './LetterForm';

/** Letters compartment (UC-18). */
export function LettersBox({ today }: { today: string }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const { userId } = useJournal();
  const client = useQueryClient();
  const { letters, create, open, update, remove } = useLetters();
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [supportOpen, setSupportOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const preferences = useQuery({ queryKey: ['keepsake-preferences', userId], queryFn: getKeepsakePreferences });
  const savePreferences = useMutation({
    mutationFn: saveKeepsakePreferences,
    onSuccess: (value) => {
      client.setQueryData(['keepsake-preferences', userId], value);
      void client.invalidateQueries({ queryKey: ['letters', userId] });
    },
  });

  const fold = (id: string) => setBodies((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  const receive = (result: LetterResult) => {
    const text = result.body;
    if (text !== null) setBodies((current) => ({ ...current, [result.letter.id]: text }));
    if (result.showSupport) setSupportOpen(true);
  };

  return (
    <div className="flex flex-col gap-8">
      <LetterForm today={today} onShowSupport={() => setSupportOpen(true)} onSave={async (letter) => {
        const result = await create.mutateAsync(letter);
        setSaved(result.letter.openOn ? t('keepsakes.savedUntil', { date: formatDate(result.letter.openOn, locale) }) : t('keepsakes.saved'));
        receive(result);
      }} />

      <section aria-labelledby="keepsake-letters" className="flex flex-col gap-4">
        <h2 id="keepsake-letters" className="font-space text-xl font-extrabold sm:text-2xl">{t('keepsakes.letters')}</h2>
        <p role="status" className="text-sm font-bold text-primary empty:hidden">{saved}</p>
        {letters.isPending && <p>{t('common.loading')}</p>}
        {letters.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.errors.load')}{' '}
          <button type="button" className="underline cursor-pointer" onClick={() => void letters.refetch()}>{t('common.retry')}</button></p>}
        {letters.data?.length === 0 && <p>{t('keepsakes.empty')}</p>}
        {!!letters.data?.length && (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {letters.data.map((letter) => (
              <LetterCard key={letter.id} letter={letter} body={bodies[letter.id] ?? null} today={today}
                onOpen={async (early) => receive(await open.mutateAsync({ id: letter.id, early }))}
                onFold={() => fold(letter.id)}
                onUpdate={async (input) => receive(await update.mutateAsync({ id: letter.id, version: letter.version, input }))}
                onDelete={async () => { await remove.mutateAsync(letter.id); fold(letter.id); }} />
            ))}
          </ul>
        )}
      </section>

      {preferences.data && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={savePreferences.isPending ? savePreferences.variables.letterDueCard : preferences.data.letterDueCard}
            disabled={savePreferences.isPending} onChange={(event) => savePreferences.mutate({ letterDueCard: event.target.checked })} />
          {t('keepsakes.dueCardSetting')}
        </label>
      )}
      {savePreferences.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.errors.failed')}</p>}

      <SafetyModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} closeLabel={t('common.close')} />
    </div>
  );
}
