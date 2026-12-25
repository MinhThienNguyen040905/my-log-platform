'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SafetyModal, useJournal } from '@/features/journal';
import { useAccount } from '@/features/user';
import { listAchievements } from '../api/achievements';
import { listWins } from '../api/wins';
import { useLetters } from '../hooks/useLetters';
import { letterErrorKey } from '../utils/letter-error';
import { todayIn } from '../utils/open-date';
import { AchievementItem } from './AchievementItem';
import { Envelope } from './Envelope';
import { WinNote } from './WinNote';

const MAX_SHOWN = 5;
/** Small wins to pick from; also the most the API returns at once. */
const RECENT_WINS = 50;
const MAX_ACHIEVEMENTS = 3;

/** "Lời nhắn" tab of the calming tools: letters that may be opened today, one small win and the latest achievements. Closed letters are not mentioned. */
export function KeepsakeNotes() {
  const { t } = useTranslation();
  const { accountProfile } = useAccount();
  const { userId } = useJournal();
  const { letters, open } = useLetters();
  const wins = useQuery({ queryKey: ['wins', userId, 'notes'], queryFn: async () => (await listWins(null, RECENT_WINS)).items });
  const achievements = useQuery({ queryKey: ['achievements', userId], queryFn: listAchievements });
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const today = todayIn(accountProfile.timezone);
  const available = (letters.data ?? []).filter((letter) => !letter.openOn || letter.openOn <= today).slice(0, MAX_SHOWN);

  const read = async (id: string) => {
    setError(null);
    try {
      const result = await open.mutateAsync({ id, early: false });
      setBodies((current) => ({ ...current, [id]: result.body ?? '' }));
      if (result.showSupport) setSupportOpen(true);
    } catch (failure) {
      setError(letterErrorKey(failure));
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      {(letters.isPending || wins.isPending || achievements.isPending) && <p className="text-sm">{t('common.loading')}</p>}
      {letters.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.errors.load')}{' '}
        <button type="button" className="underline cursor-pointer" onClick={() => void letters.refetch()}>{t('common.retry')}</button></p>}
      {letters.isSuccess && wins.isSuccess && achievements.isSuccess && available.length === 0 && wins.data.length === 0 && achievements.data.length === 0 && <p className="text-sm">{t('keepsakes.notesEmpty')}</p>}
      {available.length > 0 && <h4 className="font-space text-sm font-extrabold">{t('keepsakes.notesTitle')}</h4>}
      {available.map((letter) => bodies[letter.id] !== undefined ? (
        <article key={letter.id} className="rounded-2xl border-2 border-black bg-white p-4">
          <h5 className="font-space text-sm font-extrabold break-words">{letter.title ?? t('keepsakes.untitled')}</h5>
          <p className="mt-1 whitespace-pre-wrap break-words font-hand text-lg leading-7">{bodies[letter.id]}</p>
        </article>
      ) : (
        <button key={letter.id} type="button" disabled={open.isPending} onClick={() => void read(letter.id)}
          className="shrink-0 overflow-hidden rounded-2xl border-2 border-black bg-white text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
          <Envelope className="h-20" />
          <span className="block px-4 py-2.5 text-sm font-bold break-words">{letter.title ?? t('keepsakes.untitled')}<span className="block font-normal">{t('keepsakes.tapToOpen')}</span></span>
        </button>
      ))}
      {wins.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.wins.errors.load')}{' '}
        <button type="button" className="underline cursor-pointer" onClick={() => void wins.refetch()}>{t('common.retry')}</button></p>}
      {!!wins.data?.length && <WinNote wins={wins.data} />}
      {achievements.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.achievements.errors.load')}{' '}
        <button type="button" className="underline cursor-pointer" onClick={() => void achievements.refetch()}>{t('common.retry')}</button></p>}
      {!!achievements.data?.length && <section aria-label={t('keepsakes.achievements.title')} className="flex flex-col gap-2">
        <h4 className="font-space text-sm font-extrabold">{t('keepsakes.achievements.title')}</h4>
        <ul className="flex flex-col gap-2">
          {achievements.data.slice(0, MAX_ACHIEVEMENTS).map((item) => <AchievementItem key={item.code} achievement={item} compact />)}
        </ul>
      </section>}
      {error && <p role="alert" className="text-sm font-bold text-red-700">{t(error)}</p>}
      <a href="/keepsakes" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold underline">
        {t('keepsakes.openBox')}<ExternalLink className="h-4 w-4" aria-hidden="true" /><span className="sr-only">{t('keepsakes.newTab')}</span>
      </a>
      <SafetyModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} closeLabel={t('common.close')} />
    </div>
  );
}
