'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Archive } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TodayLabel } from '@/components/ui/TodayLabel';
import { useJournal } from '@/features/journal';
import { SelfCareGoalsChecklist, WeeklyHabitCard } from '@/features/selfcare';
import { useAccount } from '@/features/user';
import { ThinkingPatternNotes } from './ThinkingPatternNotes';

/** Góc thấu hiểu: pinned notes to reflect on, then this week's habits and the user's goals. Numbers live on the overview. */
export function InsightView() {
  const { t } = useTranslation();
  const { userId } = useJournal();
  const { accountProfile } = useAccount();
  const router = useRouter();
  const bookId = useSearchParams().get('book');
  const openBook = useCallback((id: string | null) => {
    router.replace(id ? `/insight?book=${encodeURIComponent(id)}` : '/insight', { scroll: false });
  }, [router]);

  return <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
    <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-2">
      <div>
        <h1 className="font-hand text-4xl leading-tight sm:text-5xl"><span className="lime-marker">{t('insight.title')}</span></h1>
        <p className="mt-1 text-sm text-on-surface-variant">{t('insight.subtitle')}</p>
      </div>
      <TodayLabel timezone={accountProfile.timezone} />
    </header>
    <ThinkingPatternNotes key={userId} userId={userId} bookId={bookId} onOpen={openBook} />
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <WeeklyHabitCard />
      <SelfCareGoalsChecklist />
    </div>
    <Link href="/keepsakes" className="inline-flex min-h-11 w-fit items-center gap-2 font-bold underline">
      <Archive className="h-5 w-5" aria-hidden="true" />{t('keepsakes.openBox')}
    </Link>
  </div>;
}
