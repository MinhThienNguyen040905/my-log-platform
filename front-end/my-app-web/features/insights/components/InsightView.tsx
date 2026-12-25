'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useJournal } from '@/features/journal';
import { HabitTrackerCard, SelfCareGoalsChecklist } from '@/features/selfcare';
import { listInsights } from '../api/insights';
import { isPatternInsight } from '../utils/pattern-insights';
import { PatternInsightsPanel } from './PatternInsightsPanel';
import { ThinkingPatternsPanel } from './ThinkingPatternsPanel';

export function InsightView() {
  const { t } = useTranslation();
  const { userId } = useJournal();
  const insights = useQuery({ queryKey: ['insights', userId, 20], queryFn: () => listInsights({ limit: 20 }) });
  return <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-8">
    <header>
      <h1 className="font-space text-2xl sm:text-4xl font-extrabold">{t('insight.title')}</h1>
      <p className="mt-2 text-sm text-on-surface-variant">{t('overview.insightDescription')}</p>
      <Link href="/keepsakes" className="mt-2 inline-flex min-h-11 items-center text-sm font-bold underline">{t('keepsakes.openBox')}</Link>
    </header>
    <HabitTrackerCard />
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-7 flex flex-col gap-6">
        <PatternInsightsPanel insights={(insights.data?.items ?? []).filter(isPatternInsight)} loading={insights.isPending}
          error={insights.isError} onRetry={() => void insights.refetch()} />
        <ThinkingPatternsPanel userId={userId} />
      </div>
      <div className="lg:col-span-5"><SelfCareGoalsChecklist /></div>
    </div>
  </div>;
}
