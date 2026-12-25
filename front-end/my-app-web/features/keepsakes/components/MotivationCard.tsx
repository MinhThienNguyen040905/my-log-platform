'use client';

import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { NeoButton } from '@/components/ui/NeoButton';
import { useJournal } from '@/features/journal';
import { ApiError } from '@/lib/api/client';
import { getMotivation, saveMotivation, type Motivation } from '../api/achievements';
import { PLAIN_BUTTON } from './Confirm';

const MAX_TEXT = 500;

/** "Why I started", in the user's own words. Saving an empty text removes it. */
export function MotivationCard() {
  const { t } = useTranslation();
  const id = useId();
  const { userId } = useJournal();
  const client = useQueryClient();
  const queryKey = ['motivation', userId];
  const motivation = useQuery({ queryKey, queryFn: getMotivation });
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: ({ text, version }: { text: string; version: number }) => saveMotivation(text, version),
    onSuccess: (value: Motivation) => { client.setQueryData(queryKey, value); setDraft(null); },
    // The draft stays; a second try then uses the current version.
    onError: () => client.invalidateQueries({ queryKey }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft === null || !motivation.data || save.isPending) return;
    save.mutate({ text: draft, version: motivation.data.version });
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <h3 className="font-space text-base font-extrabold" id={`${id}-title`}>{t('keepsakes.achievements.why')}</h3>
      {motivation.isPending && <p>{t('common.loading')}</p>}
      {motivation.isError && !motivation.data && <p role="alert" className="text-sm text-red-700">{t('keepsakes.achievements.errors.load')}{' '}
        <button type="button" className="underline cursor-pointer" onClick={() => void motivation.refetch()}>{t('common.retry')}</button></p>}
      {motivation.data && draft === null && <>
        {motivation.data.text
          ? <p className="whitespace-pre-wrap break-words font-hand text-xl leading-8 [overflow-wrap:anywhere]">{motivation.data.text}</p>
          : <p className="text-sm text-on-surface-variant">{t('keepsakes.achievements.whyEmpty')}</p>}
        <button type="button" className={PLAIN_BUTTON} onClick={() => { save.reset(); setDraft(motivation.data.text ?? ''); }}>
          {t(motivation.data.text ? 'keepsakes.achievements.whyEdit' : 'keepsakes.achievements.whyWrite')}
        </button>
      </>}
      {draft !== null && (
        <form onSubmit={submit} className="flex w-full flex-col gap-3">
          <textarea aria-labelledby={`${id}-title`} autoFocus value={draft} rows={3} maxLength={MAX_TEXT} disabled={save.isPending} onChange={(event) => setDraft(event.target.value)}
            className="resize-y rounded-xl border-2 border-black bg-white p-3 text-base" />
          {save.isError && <p role="alert" className="text-sm font-bold text-red-700">
            {t(save.error instanceof ApiError && save.error.status === 409 ? 'keepsakes.achievements.errors.changed' : 'keepsakes.errors.failed')}</p>}
          <div className="flex flex-wrap gap-2">
            <NeoButton type="submit" size="sm" disabled={save.isPending} className="min-h-11 disabled:opacity-50">{t('common.save')}</NeoButton>
            <NeoButton type="button" size="sm" variant="outline" className="min-h-11" onClick={() => setDraft(null)}>{t('common.cancel')}</NeoButton>
          </div>
        </form>
      )}
    </div>
  );
}
