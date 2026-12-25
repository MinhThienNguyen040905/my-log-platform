'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Archive } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';
import { useJournal } from '@/features/journal';
import { HabitTrackerCard, SelfCareGoalsChecklist } from '@/features/selfcare';
import { PatternInsightsShelf } from './PatternInsightsShelf';
import { ShelfMascot } from './ShelfMascot';
import { ThinkingPatternsShelf } from './ThinkingPatternsShelf';

/** Góc thấu hiểu: observations are books on two shelves; habits and goals keep their own cards below. */
export function InsightView() {
  const { t } = useTranslation();
  const { userId } = useJournal();
  const router = useRouter();
  const bookId = useSearchParams().get('book');
  const openBook = useCallback((id: string | null) => {
    router.replace(id ? `/insight?book=${encodeURIComponent(id)}` : '/insight', { scroll: false });
  }, [router]);

  return <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
    <header>
      <h1 className="font-space text-2xl font-extrabold sm:text-4xl">{t('insight.title')}</h1>
      <p className="mt-2 text-sm text-on-surface-variant">{t('insightShelf.hint')}</p>
    </header>
    <div role="group" className={styles.case} aria-label={t('insightShelf.case')}>
      <PatternInsightsShelf userId={userId} bookId={bookId} onOpen={openBook} side={<div className="hidden w-32 sm:block"><ShelfMascot /></div>} />
      <ThinkingPatternsShelf userId={userId} bookId={bookId} onOpen={openBook} side={<Link href="/keepsakes"
        className="mb-[5px] flex w-24 flex-col items-center gap-1 rounded-t-lg border-[2.5px] border-b-0 border-black bg-(--theme-note-2) px-2 py-4 text-center text-sm font-bold text-black underline sm:w-40">
        <Archive className="h-7 w-7" aria-hidden="true" />{t('keepsakes.openBox')}
      </Link>} />
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <HabitTrackerCard />
      <SelfCareGoalsChecklist />
    </div>
  </div>;
}
