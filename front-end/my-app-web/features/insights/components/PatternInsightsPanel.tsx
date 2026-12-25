'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EyeOff, RefreshCw } from 'lucide-react';
import { formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { hideInsight, listInsights, refreshInsights, type Insight } from '../api/insights';
import { isPatternInsight, summarizeEvidence } from '../utils/pattern-insights';

/** Emotion/tag/topic patterns count journal entries; the others count days. */
const ENTRY_TYPES = ['EMOTION_TOPIC_COOCCURRENCE', 'TAG_MOOD_ASSOCIATION', 'TOPIC_SHIFT'];
const textButton = 'inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-bold underline disabled:cursor-default disabled:opacity-60';

/**
 * Last-30-day pattern insights on the overview (spec UC-15). Without any, only one line with the refresh button is left:
 * the scheduled refresh is off by default, so hiding the button too would make the feature unreachable.
 */
export function PatternInsightsPanel({ userId }: { userId: string | null }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['insights', userId, 20], queryFn: () => listInsights({ limit: 20 }) });
  const refresh = useMutation({
    mutationFn: refreshInsights,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['insights'] }),
  });
  const insights = (query.data?.items ?? []).filter(isPatternInsight);

  return <section aria-labelledby="pattern-insights-title">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id="pattern-insights-title" className="font-hand text-3xl leading-tight">{t('pattern.title')}</h2>
      <button type="button" className={textButton} disabled={refresh.isPending} onClick={() => refresh.mutate()}>
        <RefreshCw className={`h-4 w-4 ${refresh.isPending ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
        {t(refresh.isPending ? 'pattern.refreshing' : 'pattern.refresh')}
      </button>
    </div>
    {refresh.isError && <p role="alert" className="text-sm text-red-700">{t('pattern.refreshError')}</p>}
    {query.isPending && <p role="status">{t('status.loadingAnalysis')}</p>}
    {query.isError && <p role="alert">{t('insight.insightError')} <button type="button" className={textButton} onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
    {query.isSuccess && insights.length === 0 && <p className="text-sm text-on-surface-variant">{t('pattern.emptyTitle')}. {t('pattern.emptyDescription')}</p>}
    {insights.length > 0 && <>
      <ul className="mt-3 grid items-start gap-5 md:grid-cols-2 lg:grid-cols-3">
        {insights.map((insight) => <PatternCard key={insight.id} insight={insight} />)}
      </ul>
      {/* No-causation reminder (FR-INSIGHT-03). */}
      <p className="mt-4 text-sm text-on-surface-variant"><strong>{t('insight.science')}</strong> {t('insight.scienceDescription')}</p>
    </>}
  </section>;
}

function PatternCard({ insight }: { insight: Insight }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const evidenceId = useId();
  const title = t(`pattern.types.${insight.type}`, { defaultValue: t('pattern.types.default') });
  const hide = useMutation({
    mutationFn: () => hideInsight(insight.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['insights'] }),
  });
  return <li className="flex flex-col gap-2 rounded-2xl border-2 border-black bg-white p-5 shadow-neo">
    <h3 className="font-hand text-2xl leading-tight">{title}</h3>
    <p className="font-medium leading-relaxed">{insight.narrative}</p>
    <p className="text-xs text-gray-700">{t(ENTRY_TYPES.includes(insight.type) ? 'pattern.sampleEntries' : 'pattern.sampleDays', { count: insight.sampleSize })} · {formatDateRange(insight.from, insight.to, locale)}</p>
    {insight.generatedBy === 'AI_ASSISTED' && <p className="text-xs text-gray-700">{t('pattern.aiWording')}. {t('pattern.aiWordingHint')}</p>}
    <div className="flex flex-wrap gap-x-5">
      <button type="button" className={textButton} aria-expanded={open} aria-controls={evidenceId} onClick={() => setOpen((value) => !value)}>
        {t(open ? 'pattern.hideEvidence' : 'pattern.showEvidence')}
      </button>
      <button type="button" className={textButton} disabled={hide.isPending} onClick={() => hide.mutate()}>
        <EyeOff className="h-4 w-4" aria-hidden="true" />{t('pattern.hide')}
      </button>
    </div>
    {hide.isError && <p role="alert" className="text-sm text-red-700">{t('pattern.hideError')}</p>}
    <div id={evidenceId} hidden={!open} className="pt-2">{open && <EvidenceChart insight={insight} />}</div>
  </li>;
}

function EvidenceChart({ insight }: { insight: Insight }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const summary = summarizeEvidence(insight.evidence);
  if (!summary) return <p>{t('pattern.noEvidence')}</p>;
  if (summary.kind === 'share') {
    return <>
      <div className="mb-3 h-5 overflow-hidden rounded-lg border-2 border-black bg-white" aria-hidden="true">
        <div className="h-full bg-(--theme-chart-mood)" style={{ width: `${(summary.present / summary.total) * 100}%` }} />
      </div>
      <p>{t(summary.metric.startsWith('TOPIC_') ? 'pattern.topicShareEvidence' : 'pattern.shareEvidence', { present: summary.present, total: summary.total })}</p>
    </>;
  }
  const { bars } = summary;
  return <figure>
    <figcaption className="mb-3 text-sm font-bold">{t(`pattern.metrics.${summary.metric}`, { defaultValue: summary.metric })}</figcaption>
    <div className="flex h-40 items-end gap-1 border-b-2 border-black" role="img" aria-label={bars.map((bar) => `${bar.date}: ${bar.value}`).join(', ')}>
      {bars.map((bar) => <div key={bar.date} title={`${bar.date}: ${bar.value}`} className="min-w-0 max-w-10 flex-1 rounded-t bg-(--theme-chart-mood)" style={{ height: `${bar.ratio * 100}%` }} />)}
    </div>
    <p className="mt-1 text-xs text-gray-700">{formatDateRange(bars[0].date, bars[bars.length - 1].date, locale)}</p>
  </figure>;
}
