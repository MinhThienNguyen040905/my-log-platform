'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTranslation } from 'react-i18next';
import { HabitWeekSummary } from '@/features/selfcare';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { formatDateRange } from '@/lib/date/format-date';
import type { Report } from '../api/reports';
import { codeChanges, compareMetric, formatDay, formatScore, highlightDays } from '../utils/report-highlights';
import { dailyPoints } from '../utils/bookshelf';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';

const METRICS = [
  { key: 'averageMood', label: 'report.mood', unit: '/10', threshold: 0.3, divisor: 1 },
  { key: 'averageStress', label: 'report.stress', unit: '/10', threshold: 0.3, divisor: 1 },
  { key: 'averageEnergy', label: 'report.energy', unit: '/10', threshold: 0.3, divisor: 1 },
  { key: 'averageSleepMinutes', label: 'report.sleep', unit: 'report.hours', threshold: 15, divisor: 60 },
] as const;

/** The two open pages of a READY weekly reflection. Everything but the habits comes from the saved snapshot. */
export function WeeklyBookPages({ report }: { report: Report }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const days = highlightDays(report);
  return <div className={styles.pages}>
    <div className={`${styles.paper} ${styles.page}`}>
      <span className={styles.date}>{formatDateRange(report.from, report.to, locale)}</span>
      <h2 className={styles.heading}>{t('report.yourWeek')}</h2>
      {report.narrative && <p className="mt-3 leading-relaxed">{report.narrative}</p>}
      {report.generatedBy === 'AI_ASSISTED' && <p className="mt-1 text-xs text-gray-700">{t('report.aiWording')}</p>}
      <table className={styles.table}>
        <thead><tr><th scope="col">{t('bookshelf.metric')}</th><th scope="col">{t('bookshelf.thisWeek')}</th><th scope="col">{t('bookshelf.compare')}</th></tr></thead>
        <tbody>{METRICS.map(({ key, label, unit, threshold, divisor }) => {
          const { current, previous, trend } = compareMetric(report, key, threshold);
          const shown = (value: number | null) => formatScore(value === null ? null : value / divisor, locale);
          return <tr key={key}>
            <th scope="row">{t(label)}</th>
            <td>{current === null ? '–' : `${shown(current)}${unit === '/10' ? unit : t(unit)}`}</td>
            <td>{trend === null ? t('bookshelf.noComparison') : t(`bookshelf.trend.${trend}`, { value: shown(previous) })}</td>
          </tr>;
        })}</tbody>
      </table>
      <p className="mt-2 text-xs text-gray-700">{t('report.journalDays', {
        days: Number(report.metrics.journalDays ?? 0), total: Number(report.metrics.periodDays ?? 0), streak: Number(report.metrics.longestJournalStreak ?? 0),
      })}</p>
      <Codes report={report} metric="topEmotions" title={t('report.emotions')} labels="report.emotionLabels" />
      <Codes report={report} metric="topTopics" title={t('report.topics')} labels="report.topicLabels" />
    </div>
    <div className={`${styles.paper} ${styles.page}`}>
      <DailyChart report={report} />
      <Section title={t('bookshelf.habits')}><HabitWeekSummary monday={report.from} /></Section>
      {days.length > 0 && <Section title={t('bookshelf.daysToRevisit')}>
        {days.map((day) => <div key={day.kind} className={`${styles.day} ${day.kind === 'lowest' ? styles.low : ''}`}>
          {t(day.kind === 'best' ? 'report.bestDay' : 'report.lowestDay')}
          <b>{formatDay(day.date, locale)} · {t('report.moodValue', { value: formatScore(day.mood, locale) })}</b>
          {day.entryId && <Link href={`/journal-editor?id=${day.entryId}`}>
            {day.title ? t('report.openEntryTitled', { title: day.title }) : t('report.openEntry')}
          </Link>}
        </div>)}
      </Section>}
      <p className="mt-4 text-xs text-gray-700">
        {report.timezone} · {t('report.sample')} {report.sampleSize} {t('report.days')}
        {report.version > 1 && <> · {t('report.version', { version: report.version })}</>}. {t('report.disclaimer')}
      </p>
    </div>
  </div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title}><h3 className={styles.sub}>{title}</h3>{children}</section>;
}

function Codes({ report, metric, title, labels }: { report: Report; metric: 'topEmotions' | 'topTopics'; title: string; labels: string }) {
  const { t } = useTranslation();
  const items = codeChanges(report, metric);
  if (items.length === 0) return null;
  return <Section title={title}>
    <ul className={`${styles.chips} ${metric === 'topTopics' ? styles.topics : ''}`}>
      {items.map((item) => <li key={item.code}><b>{t(`${labels}.${item.code}`, { defaultValue: item.code })}</b> × {item.count}</li>)}
    </ul>
  </Section>;
}

function DailyChart({ report }: { report: Report }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const points = dailyPoints(report);
  if (!points.some((point) => point.mood !== null || point.stress !== null)) {
    return <Section title={t('bookshelf.daily')}><p className="text-sm">{t('report.noData')}</p></Section>;
  }
  const weekday = (date: string) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
  const summary = points.map((point) => `${formatDay(point.date, locale)}: ${t('bookshelf.mood')} ${formatScore(point.mood, locale)}, ${t('bookshelf.stress')} ${formatScore(point.stress, locale)}`).join('; ');
  return <Section title={t('bookshelf.daily')}>
    <div className={styles.legend} aria-hidden="true"><span><i />{t('bookshelf.mood')}</span><span><i className={styles.stress} />{t('bookshelf.stress')}</span></div>
    <p className="sr-only">{summary}</p>
    <div className="mt-2 h-44" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -28 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="#11111126" />
          <XAxis dataKey="date" tickFormatter={weekday} interval={0} tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: '#574f42' }} />
          <YAxis domain={[0, 10]} ticks={[0, 5, 10]} tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: '#574f42' }} />
          <Tooltip labelFormatter={(date) => formatDay(String(date), locale)} />
          <Line dataKey="stress" name={t('bookshelf.stress')} stroke="var(--theme-chart-stress)" strokeWidth={3} strokeDasharray="7 6" dot={{ r: 4, fill: '#fff', strokeDasharray: '0' }} isAnimationActive={false} />
          <Line dataKey="mood" name={t('bookshelf.mood')} stroke="var(--theme-chart-mood)" strokeWidth={3} dot={{ r: 4, fill: 'var(--theme-chart-mood)' }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </Section>;
}
