'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Flame, HeartHandshake } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TodayLabel } from '@/components/ui/TodayLabel';
import { ReportsOverview } from '@/features/reporting';
import { useJournal, SafetyModal } from '@/features/journal';
import { useAccount } from '@/features/user';
import { INSIGHT_HISTORY_RANGE, ShelfMascot, toMascotChoice } from '@/features/insights';
import { LetterDueCard } from '@/features/keepsakes';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { getDashboard, type Dashboard } from '../api/dashboard';
import { HeroActions } from './HeroActions';
import { OverviewData } from './OverviewData';
import { RecentMemories } from './RecentMemories';
import styles from './DashboardView.module.css';

/** Tổng quan: the weekly bookshelf, then the user's numbers. Monthly reflections open in place of both. */
export function DashboardView() {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const router = useRouter();
  const search = useSearchParams();
  const monthly = search.get('view') === 'monthly';
  const updateSearch = (values: Record<string, string | null>) => {
    const params = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(values)) { if (value === null) params.delete(key); else params.set(key, value); }
    router.replace(params.size ? `/dashboard?${params}` : '/dashboard', { scroll: false });
  };
  const { streakCount, userId } = useJournal();
  const { accountProfile, userProfile } = useAccount();
  const [supportOpen, setSupportOpen] = useState(false);
  const name = accountProfile.displayName?.trim() || accountProfile.penName?.trim() || (locale === 'en' ? 'there' : 'bạn');
  // Weekly books start once there are enough journal days; the numbers below compare against the same history.
  const history = useQuery<Dashboard>({ queryKey: ['dashboard', userId, INSIGHT_HISTORY_RANGE], queryFn: () => getDashboard(INSIGHT_HISTORY_RANGE) });
  const journalDays = history.isSuccess ? history.data.timeline.filter((day) => day.journalCount > 0).length : null;
  const reports = { timezone: accountProfile.timezone, journalDays, reportId: search.get('report') };

  return <div className={`${styles.root} mx-auto flex max-w-7xl flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8`}>
    <LetterDueCard />
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="font-hand text-4xl leading-tight wrap-anywhere sm:text-5xl">
          {t('dashboard.greeting', { name })} <span className="lime-marker">{t('dashboard.today')}</span> {t('dashboard.feeling')}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <TodayLabel timezone={accountProfile.timezone} />
          <span className={styles.streak}><Flame className="h-4 w-4 shrink-0 fill-orange-500 text-orange-600" aria-hidden="true" />{t('dashboard.streak', { count: streakCount })}</span>
        </div>
      </div>
      <HeroActions userId={userId} timezone={accountProfile.timezone} />
    </header>

    {monthly ? <div className="flex flex-col gap-4">
      <button type="button" className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 font-bold underline" onClick={() => updateSearch({ view: null, report: null })}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('overview.back')}
      </button>
      <ReportsOverview key={`${userId}|monthly`} type="MONTHLY" {...reports} onSelect={(id) => updateSearch({ report: id })} />
    </div> : <>
      <ReportsOverview key={`${userId}|weekly`} type="WEEKLY" {...reports} onSelect={(id) => updateSearch({ view: null, report: id })}
        action={<button type="button" className={styles.monthly} onClick={() => updateSearch({ view: 'monthly', report: null })}>{t('bookshelf.monthly')}</button>}
        mascot={toMascotChoice(userProfile.mascot) === 'off' ? undefined : <ShelfMascot />} />
      <OverviewData key={userId} userId={userId} history={history} range={search.get('range')} onRange={(range) => updateSearch({ range })} />
      <RecentMemories userId={userId} />
    </>}

    <footer className="flex flex-col gap-4">
      <div className={styles.support}>
        <HeartHandshake className="h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm"><strong>{t('dashboard.supportQuestion')}</strong> {t('dashboard.supportDescription')}</p>
        <button type="button" onClick={() => setSupportOpen(true)} className="min-h-11 cursor-pointer rounded-[10px] border-2 border-black bg-white px-4 text-sm font-bold">{t('dashboard.openSupport')}</button>
      </div>
      <div className="flex flex-wrap gap-x-6 text-sm font-bold">
        <Link href="/history-calendar" className="inline-flex min-h-11 items-center underline">{t('dashboard.viewAll')}</Link>
        <Link href="/keepsakes" className="inline-flex min-h-11 items-center underline">{t('keepsakes.title')}</Link>
      </div>
    </footer>
    <SafetyModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
  </div>;
}
