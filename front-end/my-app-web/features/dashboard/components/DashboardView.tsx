'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ReportsOverview } from '@/features/reporting';
import { useJournal, SafetyModal, getRecentEntries } from '@/features/journal';
import { useAccount } from '@/features/user';
import { INSIGHT_HISTORY_RANGE, INSIGHT_MIN_JOURNAL_DAYS, MascotPanel, PinnedInsightNotes, ShelfMascot, toMascotChoice } from '@/features/insights';
import { TodayTasksCard, WeeklyHabitCard } from '@/features/selfcare';
import { LetterDueCard } from '@/features/keepsakes';
import { HeroActions } from './HeroActions';
import styles from './DashboardView.module.css';
import { MetricCard } from './MetricCard';
import { metricTrend, type MetricKey } from '../utils/metric-trend';
import { getDashboard, type Dashboard } from '../api/dashboard';
import { MoodStressTrendChart } from './MoodStressTrendChart';
import { EmotionDistributionChart } from './EmotionDistributionChart';
import { moodColor, moodSpectrum, toneSpectrum, topicLabel } from '../utils/spectrum';
import { formatDateRange } from '@/lib/date/format-date';
import { formatDate } from '@/lib/date/format-date';
import { useQuery } from '@tanstack/react-query';
import { WashiTape, PolaroidCard } from '@/components/ui/ScrapbookDecorations';
import { useTranslation } from 'react-i18next';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import {
  Flame,
  Calendar,
  Smile,
  Activity,
  Zap,
  Moon,
  Sparkles,
  HeartHandshake,
} from 'lucide-react';

export function DashboardView() {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const router = useRouter();
  const search = useSearchParams();
  const view = search.get('view') === 'weekly' ? 'weekly' : search.get('view') === 'monthly' ? 'monthly' : 'recent';
  const range = search.get('range') === '7d' ? '7d' : search.get('range') === '90d' ? '90d' : '30d';
  const windowDays = Number.parseInt(range, 10);
  const updateSearch = (values: Record<string, string | null>) => {
    const params = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(values)) { if (value === null) params.delete(key); else params.set(key, value); }
    router.replace(`/dashboard?${params}`, { scroll: false });
  };
  const { streakCount, userId } = useJournal();
  const { accountProfile, userProfile } = useAccount();
  const mascotHidden = toMascotChoice(userProfile.mascot) === 'off';
  const dashboardQuery = useQuery<Dashboard>({ queryKey: ['dashboard', userId, range], queryFn: () => getDashboard(range) });
  const recentQuery = useQuery({ queryKey: ['journal', userId, 'recent', 2], queryFn: () => getRecentEntries(2) });
  const recentEntries = recentQuery.data ?? [];
  const dashboard = dashboardQuery.data;
  const dashboardError = dashboardQuery.isError;
  const stats = dashboard?.timeline ?? [];
  const average = (key: 'moodScore' | 'stressScore' | 'energyScore' | 'sleepMinutes') => {
    const values = stats.map((day) => day[key]).filter((value): value is number => value !== null);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  const mood = average('moodScore');
  const stress = average('stressScore');
  const energy = average('energyScore');
  const sleep = average('sleepMinutes');
  const greetingName = accountProfile.displayName?.trim() || accountProfile.penName?.trim() || (locale === 'en' ? 'there' : 'bạn');
  // Same rule and cached query as the Insight page: hint only until weekly reflections unlock.
  const historyQuery = useQuery<Dashboard>({ queryKey: ['dashboard', userId, INSIGHT_HISTORY_RANGE], queryFn: () => getDashboard(INSIGHT_HISTORY_RANGE) });
  const journalDays = historyQuery.data?.timeline.filter((day) => day.journalCount > 0).length ?? 0;
  const daysToUnlock = historyQuery.isSuccess ? Math.max(0, INSIGHT_MIN_JOURNAL_DAYS - journalDays) : 0;
  const trend = (key: MetricKey) => historyQuery.data && range !== '90d'
    ? metricTrend(historyQuery.data.timeline, historyQuery.data.to, key, windowDays)
    : { current: null, previous: null, direction: null, good: null };
  const score = (value: number | null): string | null => value === null ? null
    : value.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const [trendView, setTrendView] = useState<'both' | 'mood' | 'stress'>('mood');
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState(false);
  const [todayLabel, setTodayLabel] = useState('');

  useEffect(() => {
    const updateToday = () => {
      setTodayLabel(new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
        timeZone: accountProfile.timezone,
      }).format(new Date()));
    };
    const initialTimer = window.setTimeout(updateToday, 0);
    const refreshTimer = window.setInterval(updateToday, 60_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(refreshTimer);
    };
  }, [accountProfile.timezone, locale]);

  return (
    <div className={`${styles.root} max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-8 selection:bg-primary-container selection:text-black`}>
      {/* 0. Unlock hint for new users: hidden once weekly reflections are available. */}
      {daysToUnlock > 0 && <div data-testid="insight-unlock-hint" className={`${styles.hint} p-4 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary-container border border-black flex items-center justify-center font-bold text-black shrink-0">
            <Sparkles className="w-5 h-5 text-black" />
          </div>
          <div>
            <span className="font-space text-xs font-extrabold uppercase text-black block">
              {t('dashboard.progress')}
            </span>
            <p className="font-sans text-xs text-gray-700 mt-0.5">
              {t('dashboard.recorded', { count: daysToUnlock })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard?view=weekly"
            className="text-xs font-space font-bold underline text-black hover:text-primary flex items-center gap-1"
          >
            {t('dashboard.evidence')}
          </Link>
        </div>
      </div>}

      <LetterDueCard />

      {/* 1. HERO: greeting, one main action for today, and the mascot's 7-day message. */}
      <section className="relative w-full">
        <WashiTape color="lavender" rotate={-2} className="absolute -top-3 left-10 w-28 z-20" />

        <div className={styles.hero}>
          <div className={styles.heroMeta}>
            <span className={styles.date}>
              <Calendar className="w-4 h-4 text-on-surface stroke-[2.5]" aria-hidden="true" />
              {todayLabel || t('dashboard.loadingDate')}
            </span>
            <span className={styles.streak}>
              <Flame className="w-4 h-4 text-orange-600 fill-orange-500 shrink-0" aria-hidden="true" />
              <span className="font-space text-xs sm:text-sm font-extrabold">{t('dashboard.streak', { count: streakCount })}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className={`${mascotHidden ? 'lg:col-span-12' : 'lg:col-span-7'} flex flex-col gap-5`}>
              <h1 className="font-space text-2xl sm:text-4xl lg:text-5xl font-extrabold text-on-surface tracking-tight leading-tight">
                {t('dashboard.greeting', { name: greetingName })}{' '}
                <span className={styles.today}>
                  {t('dashboard.today')}
                </span>{' '}
                {t('dashboard.feeling')}
              </h1>
              <HeroActions userId={userId} timezone={accountProfile.timezone} />
            </div>
            {!mascotHidden && <MascotPanel size="min(100%, clamp(220px, 23vw, 280px))" className="min-w-0 lg:col-span-5 lg:pl-6" />}
          </div>


        </div>
      </section>

      <nav aria-label={t('overview.view')} className={styles.views}>
        {(['recent', 'weekly', 'monthly'] as const).map((item) => <button key={item} type="button"
          aria-pressed={view === item} onClick={() => updateSearch({ view: item, report: null })}
          className="font-space">
          {t(`overview.${item}`)}
        </button>)}
      </nav>
      {historyQuery.isError && <p role="alert" className="text-sm text-red-700">{t('dashboard.metricsError')} <button className="underline" onClick={() => void historyQuery.refetch()}>{t('common.retry')}</button></p>}
      {view === 'recent' ? <>
        <section className={styles.ranges} aria-label={t('overview.range')}>
          {(['7d', '30d', '90d'] as const).map((value) => <button key={value} type="button" aria-pressed={range === value}
            className="font-space"
            onClick={() => updateSearch({ range: value })}>{t('overview.days', { count: Number.parseInt(value, 10) })}</button>)}
          {dashboard && <p className="text-sm">{formatDateRange(dashboard.from, dashboard.to, locale)} · {dashboard.timezone}</p>}
        </section>
          {/* Four numbers for the last 30 days, each against the 30 days before. */}
          <div className={styles.metrics}>
            <MetricCard tone="mood" label={t('dashboard.moodAverage')} value={score(mood)} unit="/10" trend={trend('moodScore')} formatPrevious={(v) => score(v) ?? ''}
              icon={<Smile className="w-5 h-5 text-green-800 stroke-[2.5]" />} iconTone="bg-mood-calm-joy/30" />
            <MetricCard tone="stress" label={t('dashboard.stressAverage')} value={score(stress)} unit="/10" trend={trend('stressScore')} formatPrevious={(v) => score(v) ?? ''}
              icon={<Activity className="w-5 h-5 text-red-700 stroke-[2.5]" />} iconTone="bg-mood-anxiety-stress/20" />
            <MetricCard tone="energy" label={t('dashboard.energyAverage')} value={score(energy)} unit="/10" trend={trend('energyScore')} formatPrevious={(v) => score(v) ?? ''}
              icon={<Zap className="w-5 h-5 text-yellow-700 fill-yellow-500 stroke-[2.5]" />} iconTone="bg-mood-hope-energy/40" />
            <MetricCard tone="sleep" label={t('dashboard.sleepAverage')} value={sleep === null ? null : score(sleep / 60)} unit={t('dashboard.hours')} trend={trend('sleepMinutes')}
              formatPrevious={(minutes) => `${score(minutes / 60)}${t('dashboard.hours')}`}
              icon={<Moon className="w-5 h-5 text-blue-700 fill-blue-500 stroke-[2.5]" />} iconTone="bg-mood-sadness-reflect/20" />
          </div>
          {dashboardError && <p role="alert" className="mt-3 text-sm text-red-700">{t('dashboard.metricsError')} <button type="button" className="underline" onClick={() => void dashboardQuery.refetch()}>{t('common.retry')}</button></p>}
      {/* 2. CORE COLLAGE BENTO GRID (FR-10, FR-06, FR-07) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* COLUMN 1 (7 cols): MOOD & STRESS 14-DAY DUAL TREND CHART (FR-10) */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div className={styles.chartPaper}>

            <div className={`${styles.sectionHeading} flex flex-wrap items-center justify-between gap-2 pb-4`}>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-primary-container"></span>
                <h2 className="font-space text-lg font-bold text-on-surface">{t('dashboard.trends')}</h2>
              </div>
              
              {/* Trend View Filter Chips */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTrendView('both')}
                  className={`text-xs font-space font-bold px-3 py-2 rounded-full transition-colors cursor-pointer ${
                    trendView === 'both' ? 'bg-black text-white' : 'bg-gray-100 hover:bg-gray-200'
                  }`}
                >
                  {t('dashboard.both')}
                </button>
                <button
                  type="button"
                  onClick={() => setTrendView('mood')}
                  className={`text-xs font-space font-bold px-3 py-2 rounded-full transition-colors cursor-pointer ${
                    trendView === 'mood' ? 'bg-primary-container text-black' : 'bg-gray-100 hover:bg-gray-200'
                  }`}
                >
                  {t('dashboard.moodOnly')}
                </button>
                <button
                  type="button"
                  onClick={() => setTrendView('stress')}
                  className={`text-xs font-space font-bold px-3 py-2 rounded-full transition-colors cursor-pointer ${
                    trendView === 'stress' ? 'bg-mood-anxiety-stress text-white' : 'bg-gray-100 hover:bg-gray-200'
                  }`}
                >
                  {t('dashboard.stressOnly')}
                </button>
              </div>
            </div>

            <div className="mt-4">
              <MoodStressTrendChart data={stats} trendView={trendView} />
            </div>
          </div>

          {/* CYCLIC COMPARISON & THEMES (FR-07) */}
          <div className={styles.openSection}>
            <div className={`${styles.sectionHeading} flex flex-wrap items-center justify-between gap-2 pb-3 mb-4`}>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-secondary-container"></span>
                <h2 className="font-space text-lg font-bold text-on-surface">{t('overview.topics')}</h2>
              </div>
              <span className="font-space text-xs bg-paper-warm px-2 py-0.5 rounded font-bold">
                {t('dashboard.frequency')}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {dashboard && dashboard.topTopics.length === 0 && <p className="text-sm">{t('dashboard.noTopics')}</p>}
              {(dashboard?.topTopics ?? []).map((item, i) => (
                <span
                  key={i}
                  className={`${styles.topic} font-space`}
                >
                  <span>{topicLabel(item.code, t)}</span>
                  <span className="text-[10px] bg-black/15 px-1.5 py-0.5 rounded-full font-mono">{item.count}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* COLUMN 2 (5 cols): EMOTION SPECTRUM (FR-06) & RECENT POLAROID SHELF */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {/* EMOTION SPECTRUM (FR-06 & FR-DASH-04) */}
          <section aria-labelledby="dashboard-emotions-title" className={styles.softSection}>

            <div className={`${styles.sectionHeading} flex flex-wrap items-center justify-between gap-2 pb-3 mb-4`}>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-mood-hope-energy"></span>
                <h2 id="dashboard-emotions-title" className="font-space text-lg font-bold text-on-surface">{t('dashboard.emotions')}</h2>
              </div>
              <span className="font-space text-xs bg-paper-warm px-2 py-0.5 rounded font-bold">
                {t('overview.days', { count: windowDays })}
              </span>
            </div>

            <p className="font-sans text-xs text-on-surface-variant mb-1">{t('dashboard.emotionsHint')}</p>
            <EmotionDistributionChart
              items={moodSpectrum(dashboard?.topMoods ?? [], t)}
              emptyText={t('dashboard.noEmotions')}
              formatValue={(value) => t('dashboard.entryCount', { count: value })}
              listLabel={t('dashboard.emotions')}
            />
          </section>

          {/* TONES IN WRITING: primary analysis tone per entry, kept separate from the picked mood. */}
          <section aria-labelledby="dashboard-tones-title" className={styles.openSection}>
            <div className={`${styles.sectionHeading} flex flex-wrap items-center justify-between gap-2 pb-3 mb-4`}>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-paper-warm"></span>
                <h2 id="dashboard-tones-title" className="font-space text-lg font-bold text-on-surface">{t('dashboard.tones')}</h2>
              </div>
              <span className="font-space text-xs bg-paper-warm px-2 py-0.5 rounded font-bold">
                {t('overview.days', { count: windowDays })}
              </span>
            </div>
            <p className="font-sans text-xs text-on-surface-variant mb-1">{t('dashboard.tonesHint')}</p>
            <EmotionDistributionChart
              items={toneSpectrum(dashboard?.topEmotions ?? [], t)}
              emptyText={t('dashboard.noTones')}
              formatValue={(value) => `${value}%`}
              maxValue={100}
              listLabel={t('dashboard.tones')}
            />
          </section>

          {/* POLAROID SHELF (FR-12 & FR-JOURNAL-09) */}
          <div className={styles.openSection}>
            <div className={`${styles.sectionHeading} flex flex-wrap items-center justify-between gap-2 pb-3 mb-4`}>
              <h2 className="font-space text-lg font-bold text-on-surface">{t('dashboard.memories')}</h2>
              <Link href="/history-calendar" className="text-xs font-space font-bold underline hover:text-primary">
                {t('dashboard.viewAll')}
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {recentQuery.isError && <p role="alert" className="text-sm text-red-700">{t('dashboard.metricsError')} <button type="button" className="underline" onClick={() => void recentQuery.refetch()}>{t('common.retry')}</button></p>}
              {recentEntries.map((entry, index) => (
                <Link key={entry.id} href="/history-calendar">
                  <PolaroidCard
                    imageUrl={entry.photoUrl}
                    caption={entry.title}
                    accent={moodColor(entry.emotion?.replace('_', '-')) ?? undefined}
                    date={formatDate(entry.date, locale)}
                    rotate={index % 2 === 0 ? -2 : 2}
                  />
                </Link>
              ))}
            </div>
          </div>

          {/* Quick Support & Crisis Helpline Shortcut */}
          <div className={`${styles.support} p-4 flex flex-wrap items-center justify-between gap-3`}>
            <div className="flex items-center gap-3">
              <HeartHandshake className="w-5 h-5 text-mood-anxiety-stress shrink-0" />
              <div>
                <span className="font-space text-xs font-bold text-black block">{t('dashboard.supportQuestion')}</span>
                <span className="font-sans text-[11px] text-gray-600">{t('dashboard.supportDescription')}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSafetyModalOpen(true)}
              className="text-xs font-space font-bold px-3 py-1.5 bg-white border border-black rounded-xl shadow-neo-sm hover:bg-paper-warm transition-colors cursor-pointer shrink-0"
            >
              {t('dashboard.openSupport')}
            </button>
          </div>
        </div>
      </div>

      </> : <div data-palette="moss" className="flex flex-col gap-10"><ReportsOverview key={`${userId}|${view}`} type={view === 'monthly' ? 'MONTHLY' : 'WEEKLY'}
        timezone={accountProfile.timezone} journalDays={historyQuery.isSuccess ? journalDays : null}
        reportId={search.get('report')} onSelect={(id) => updateSearch({ report: id })}
        mascot={mascotHidden ? undefined : <ShelfMascot />} />
        {view === 'weekly' && <><PinnedInsightNotes key={userId} userId={userId} />
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"><WeeklyHabitCard /><TodayTasksCard timezone={accountProfile.timezone} /></div></>}
      </div>}
      <footer className="flex flex-wrap items-center justify-between gap-4 text-sm font-bold">
        <Link href="/insight" className="underline">{t('dashboard.evidence')}</Link>
        <Link href="/history-calendar" className="underline">{t('dashboard.viewAll')}</Link>
        <Link href="/keepsakes" className="underline">{t('keepsakes.title')}</Link>
        {view !== 'recent' && <button className="underline" onClick={() => setIsSafetyModalOpen(true)}>{t('dashboard.openSupport')}</button>}
      </footer>
      {/* Safety Modal */}
      <SafetyModal
        isOpen={isSafetyModalOpen}
        onClose={() => setIsSafetyModalOpen(false)}
      />
    </div>
  );
}
