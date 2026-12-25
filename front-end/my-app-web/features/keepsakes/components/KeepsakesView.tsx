'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useJournal } from '@/features/journal';
import { useAccount } from '@/features/user';
import { refreshAchievements } from '../api/achievements';
import { todayIn } from '../utils/open-date';
import { AchievementsBox } from './AchievementsBox';
import { LettersBox } from './LettersBox';
import { WinsBox } from './WinsBox';

const BOXES = ['letters', 'wins', 'achievements'] as const;
type Box = typeof BOXES[number];

/** Hộp lưu giữ. All compartments stay mounted, so switching never loses a letter being written. */
export function KeepsakesView() {
  const { t } = useTranslation();
  const { accountProfile } = useAccount();
  const { userId } = useJournal();
  const client = useQueryClient();
  const [box, setBox] = useState<Box>('letters');
  // Runs when the compartment is opened, not in the background: each new achievement is announced only once.
  const achievements = useMutation({
    mutationFn: refreshAchievements,
    onSuccess: () => client.invalidateQueries({ queryKey: ['achievements', userId] }),
  });
  const tabs = useRef<Partial<Record<Box, HTMLButtonElement | null>>>({});
  const today = todayIn(accountProfile.timezone);

  const select = (next: Box) => {
    if (next === 'achievements' && box !== next) achievements.mutate();
    setBox(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = BOXES[(BOXES.indexOf(box) + (event.key === 'ArrowRight' ? 1 : BOXES.length - 1)) % BOXES.length];
    select(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 pt-8 pb-28 sm:px-6 md:pb-8 lg:px-8">
      <header>
        <h1 className="font-space text-2xl font-extrabold sm:text-4xl">{t('keepsakes.title')}</h1>
        <p className="mt-2 max-w-prose text-on-surface-variant">{t('keepsakes.intro')}</p>
      </header>
      <div role="tablist" aria-label={t('keepsakes.title')} onKeyDown={onKeyDown} className="flex flex-wrap gap-2">
        {BOXES.map((item) => (
          <button key={item} ref={(node) => { tabs.current[item] = node; }} type="button" role="tab" id={`keepsake-tab-${item}`}
            aria-selected={box === item} aria-controls={`keepsake-panel-${item}`} tabIndex={box === item ? 0 : -1} onClick={() => select(item)}
            className={`min-h-11 rounded-xl border-2 border-black px-4 font-space text-sm font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${box === item ? 'bg-primary-container shadow-neo-sm' : 'bg-white hover:bg-lime-100'}`}>
            {t(`keepsakes.boxes.${item}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="keepsake-panel-letters" aria-labelledby="keepsake-tab-letters" hidden={box !== 'letters'}><LettersBox today={today} /></div>
      <div role="tabpanel" id="keepsake-panel-wins" aria-labelledby="keepsake-tab-wins" hidden={box !== 'wins'}><WinsBox today={today} /></div>
      <div role="tabpanel" id="keepsake-panel-achievements" aria-labelledby="keepsake-tab-achievements" hidden={box !== 'achievements'}>
        <AchievementsBox data={achievements.data} failed={achievements.isError} onRetry={() => achievements.mutate()} />
      </div>
    </div>
  );
}
