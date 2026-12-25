'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Activity, Moon, Smile, Zap } from 'lucide-react';
import { PatternInsightsPanel } from '@/features/insights';
import { formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { getDashboard, type Dashboard } from '../api/dashboard';
import { metricTrend, type MetricKey } from '../utils/metric-trend';
import { moodSpectrum, toneSpectrum, topicLabel } from '../utils/spectrum';
import { EmotionDistributionChart } from './EmotionDistributionChart';
import { MetricCard } from './MetricCard';
import { MoodStressTrendChart } from './MoodStressTrendChart';
import styles from './DashboardView.module.css';

const RANGES = ['7d', '30d', '90d'] as const;
type Range = (typeof RANGES)[number];
const daysOf = (range: Range) => Number.parseInt(range, 10);
const METRICS = [
  { key: 'moodScore', tone: 'mood', label: 'dashboard.moodAverage', Icon: Smile },
  { key: 'stressScore', tone: 'stress', label: 'dashboard.stressAverage', Icon: Activity },
  { key: 'energyScore', tone: 'energy', label: 'dashboard.energyAverage', Icon: Zap },
  { key: 'sleepMinutes', tone: 'sleep', label: 'dashboard.sleepAverage', Icon: Moon },
] as const;

const average = (data: Dashboard, key: MetricKey) => {
  const values = data.timeline.map((day) => day[key]).filter((value): value is number => typeof value === 'number');
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
};
const hasData = (data: Dashboard) => METRICS.some(({ key }) => average(data, key) !== null)
  || [data.topMoods, data.topEmotions, data.topTopics].some((list) => list.length > 0);

/** The numbers of the chosen range. A part without data is left out; loading and errors always show. */
export function OverviewData({ userId, history, range: requested, onRange }: {
  userId: string; history: UseQueryResult<Dashboard>; range: string | null; onRange: (range: Range) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const range = RANGES.find((item) => item === requested) ?? '30d';
  const query = useQuery<Dashboard>({ queryKey: ['dashboard', userId, range], queryFn: () => getDashboard(range) });
  const data = query.data;
  const nothingYet = !!data && !hasData(data) && history.isSuccess && !hasData(history.data);

  if (nothingYet) return <section className={styles.start} aria-labelledby="overview-start-title">
    <h2 id="overview-start-title" className="font-hand text-3xl leading-tight">{t('overview.startTitle')}</h2>
    <p>{t('overview.startBody')}</p>
    <Link href="/journal-editor" className="inline-flex min-h-11 items-center rounded-[10px] border-2 border-black bg-primary-container px-4 text-sm font-bold">{t('overview.startAction')}</Link>
  </section>;

  return <>
    <section aria-labelledby="overview-data-title" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="overview-data-title" className="font-hand text-3xl leading-tight">{t('overview.data')}</h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {data && <p className="text-sm text-on-surface-variant">{formatDateRange(data.from, data.to, locale)}</p>}
          <select aria-label={t('overview.range')} value={range} onChange={(event) => onRange(event.target.value as Range)}
            className="min-h-11 cursor-pointer rounded-[10px] border-2 border-black bg-white px-3 text-sm font-bold">
            {RANGES.map((item) => <option key={item} value={item}>{t('overview.days', { count: daysOf(item) })}</option>)}
          </select>
        </div>
      </div>
      {query.isPending && <div role="status" className={styles.loading}>{t('common.loading')}</div>}
      {query.isError && <p role="alert" className="text-red-700">{t('dashboard.metricsError')} <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
      {history.isError && !query.isError && <p role="alert" className="text-sm text-red-700">{t('dashboard.metricsError')} <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void history.refetch()}>{t('common.retry')}</button></p>}
      {data && (hasData(data) ? <Panels data={data} range={range} history={history.data} /> : <EmptyRange range={range} history={history.data} onRange={onRange} />)}
    </section>
    {(data && hasData(data)) || (history.data && hasData(history.data)) ? <PatternInsightsPanel userId={userId} /> : null}
  </>;
}

/** Offers the shortest longer range that may hold something; 30 days is only offered when it really does. */
function EmptyRange({ range, history, onRange }: { range: Range; history?: Dashboard; onRange: (range: Range) => void }) {
  const { t } = useTranslation();
  const recent = history?.timeline.slice(-30).some((day) => day.journalCount > 0 || METRICS.some(({ key }) => day[key] !== null));
  const next: Range | null = range === '90d' ? null : range === '7d' && recent ? '30d' : '90d';
  return <p className={styles.panel}>{t('overview.rangeEmpty', { count: daysOf(range) })}{' '}
    {next && <button type="button" className="min-h-11 cursor-pointer font-bold underline" onClick={() => onRange(next)}>{t('overview.tryLonger', { count: daysOf(next) })}</button>}
  </p>;
}

function Panels({ data, range, history }: { data: Dashboard; range: Range; history?: Dashboard }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const [chosenView, setChosenView] = useState<'both' | 'mood' | 'stress'>('both');
  const score = (value: number) => value.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const format = (key: MetricKey, value: number) => key === 'sleepMinutes' ? score(value / 60) : score(value);
  const trend = (key: MetricKey) => history && range !== '90d'
    ? metricTrend(history.timeline, history.to, key, daysOf(range))
    : { current: null, previous: null, direction: null, good: null };

  const metrics = METRICS.map((metric) => ({ ...metric, value: average(data, metric.key) }));
  const shown = metrics.filter((metric) => metric.value !== null);
  const missing = metrics.filter((metric) => metric.value === null).map((metric) => t(metric.label).toLocaleLowerCase(locale));
  const hasMood = metrics[0].value !== null;
  const hasStress = metrics[1].value !== null;
  const view = hasMood && hasStress ? chosenView : hasMood ? 'mood' : 'stress';
  const moods = moodSpectrum(data.topMoods, t);
  const tones = toneSpectrum(data.topEmotions, t);

  const left: ReactNode[] = [];
  const right: ReactNode[] = [];
  if (hasMood || hasStress) left.push(<section key="trend" aria-labelledby="dashboard-trend-title" className={styles.panel}>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 id="dashboard-trend-title" className="font-hand text-2xl leading-tight">{t('dashboard.trends')}</h3>
      {hasMood && hasStress && <div className={styles.chips}>
        {(['both', 'mood', 'stress'] as const).map((item) => <button key={item} type="button" aria-pressed={view === item} onClick={() => setChosenView(item)}>
          {t(item === 'both' ? 'dashboard.both' : item === 'mood' ? 'dashboard.moodAverage' : 'dashboard.stressAverage')}
        </button>)}
      </div>}
    </div>
    <MoodStressTrendChart data={data.timeline} trendView={view} />
  </section>);
  if (data.topTopics.length > 0) left.push(<section key="topics" aria-labelledby="dashboard-topics-title" className={styles.panel}>
    <h3 id="dashboard-topics-title" className="mb-3 font-hand text-2xl leading-tight">{t('overview.topics')}</h3>
    <ul className="flex flex-wrap gap-2">{data.topTopics.map((item) => <li key={item.code} className={styles.topic}>
      <span>{topicLabel(item.code, t)}</span> × {item.count}
    </li>)}</ul>
  </section>);
  if (moods.some((item) => item.value > 0)) right.push(<section key="moods" aria-labelledby="dashboard-emotions-title" className={styles.panel}>
    <h3 id="dashboard-emotions-title" className="font-hand text-2xl leading-tight">{t('dashboard.emotions')}</h3>
    <p className="mb-1 text-sm text-on-surface-variant">{t('dashboard.emotionsHint')}</p>
    <EmotionDistributionChart items={moods} emptyText={t('dashboard.noEmotions')} formatValue={(value) => t('dashboard.entryCount', { count: value })} listLabel={t('dashboard.emotions')} />
  </section>);
  if (tones.some((item) => item.value > 0)) right.push(<section key="tones" aria-labelledby="dashboard-tones-title" className={styles.panel}>
    <h3 id="dashboard-tones-title" className="font-hand text-2xl leading-tight">{t('dashboard.tones')}</h3>
    <p className="mb-1 text-sm text-on-surface-variant">{t('dashboard.tonesHint')}</p>
    <EmotionDistributionChart items={tones} emptyText={t('dashboard.noTones')} formatValue={(value) => `${value}%`} maxValue={100} listLabel={t('dashboard.tones')} />
  </section>);

  return <>
    {shown.length > 0 && <div>
      <div className={styles.metrics}>
        {shown.map(({ key, tone, label, Icon, value }) => <MetricCard key={key} tone={tone} label={t(label)} value={format(key, value as number)}
          unit={key === 'sleepMinutes' ? t('dashboard.hours') : '/10'} trend={trend(key)}
          formatPrevious={(previous) => `${format(key, previous)}${key === 'sleepMinutes' ? t('dashboard.hours') : ''}`}
          icon={<Icon className="h-5 w-5 stroke-[2.5]" />} />)}
      </div>
      {missing.length > 0 && <p className="mt-3 text-sm text-on-surface-variant">{t('overview.missing', { list: missing.join(', ') })}</p>}
    </div>}
    {(left.length > 0 || right.length > 0) && <div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-6 ${left.length && right.length ? 'lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]' : ''}`}>
      {[left, right].filter((column) => column.length > 0).map((column, i) => <div key={i} className="flex min-w-0 flex-col gap-6">{column}</div>)}
    </div>}
  </>;
}
