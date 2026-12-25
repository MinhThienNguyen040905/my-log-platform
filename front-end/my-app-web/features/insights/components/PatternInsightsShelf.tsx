'use client';

import { useCallback, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EyeOff, RefreshCw } from 'lucide-react';
import { BookDialog } from '@/components/ui/bookshelf/BookDialog';
import { TitledShelf, titledCover } from '@/components/ui/bookshelf/TitledShelf';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';
import { formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { hideInsight, listInsights, refreshInsights, type Insight } from '../api/insights';
import { isPatternInsight, summarizeEvidence } from '../utils/pattern-insights';

/** Emotion/tag/topic patterns count journal entries; the others count days. */
const ENTRY_TYPES = ['EMOTION_TOPIC_COOCCURRENCE', 'TAG_MOOD_ASSOCIATION', 'TOPIC_SHIFT'];

/** Last-30-day pattern insights (spec UC-15), one book each. */
export function PatternInsightsShelf({ userId, bookId, onOpen, side }: {
  userId: string | null; bookId: string | null; onOpen: (id: string | null) => void; side?: ReactNode;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['insights', userId, 20], queryFn: () => listInsights({ limit: 20 }) });
  const refresh = useMutation({
    mutationFn: refreshInsights,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['insights'] }),
  });
  const insights = (query.data?.items ?? []).filter(isPatternInsight);
  const titleOf = (insight: Insight) => t(`pattern.types.${insight.type}`, { defaultValue: t('pattern.types.default') });
  const index = insights.findIndex((insight) => insight.id === bookId);
  const open = insights[index];
  const turnTo = (next?: Insight) => next && (() => onOpen(next.id));
  const close = useCallback(() => onOpen(null), [onOpen]);

  return <>
    <TitledShelf id="pattern-insights-title" title={t('pattern.title')} side={side} onOpen={onOpen}
      books={insights.map((insight) => ({ id: insight.id, title: titleOf(insight) }))}
      action={<button type="button" className={styles.action} disabled={refresh.isPending} onClick={() => refresh.mutate()}>
        <RefreshCw className={`h-4 w-4 ${refresh.isPending ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
        {t(refresh.isPending ? 'pattern.refreshing' : 'pattern.refresh')}
      </button>}
      footer={<>
        {refresh.isError && <p role="alert" className="mb-2 font-bold">{t('pattern.refreshError')}</p>}
        {/* No-causation reminder (FR-INSIGHT-03): stays in sight, with or without books. */}
        <p><strong>{t('insight.science')}</strong> {t('insight.scienceDescription')}</p>
      </>}>
      {query.isPending ? <p role="status">{t('status.loadingAnalysis')}</p>
        : query.isError ? <p role="alert">{t('insight.insightError')} <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void query.refetch()}>{t('common.retry')}</button></p>
          : <><strong>{t('pattern.emptyTitle')}</strong><p>{t('pattern.emptyDescription')}</p></>}
    </TitledShelf>
    {open && <BookDialog bookId={open.id} label={titleOf(open)} cover={titledCover(index)} onClose={close}
      left={{ label: t('insightShelf.previous'), go: turnTo(insights[index - 1]) }} right={{ label: t('insightShelf.next'), go: turnTo(insights[index + 1]) }}>
      <InsightPages key={open.id} insight={open} title={titleOf(open)} onHidden={close} />
    </BookDialog>}
  </>;
}

function InsightPages({ insight, title, onHidden }: { insight: Insight; title: string; onHidden: () => void }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const queryClient = useQueryClient();
  const hide = useMutation({
    mutationFn: () => hideInsight(insight.id),
    onSuccess: () => { onHidden(); return queryClient.invalidateQueries({ queryKey: ['insights'] }); },
  });
  return <div className={styles.pages}>
    <div className={`${styles.paper} ${styles.page}`}>
      <span className={styles.date}>{formatDateRange(insight.from, insight.to, locale)}</span>
      <h2 className={styles.wrapTitle}><span>{title}</span></h2>
      <p className="mt-4 text-lg font-semibold leading-relaxed">{insight.narrative}</p>
      <p className="mt-3 text-sm text-gray-700">{t(ENTRY_TYPES.includes(insight.type) ? 'pattern.sampleEntries' : 'pattern.sampleDays', { count: insight.sampleSize })}</p>
      {insight.generatedBy === 'AI_ASSISTED' && <p className="mt-1 text-sm text-gray-700">{t('pattern.aiWording')}. {t('pattern.aiWordingHint')}</p>}
      <div className={`${styles.actions} mt-5`}>
        <button type="button" className={styles.action} disabled={hide.isPending} onClick={() => hide.mutate()}>
          <EyeOff className="h-4 w-4" aria-hidden="true" />{t('pattern.hide')}
        </button>
      </div>
      {hide.isError && <p role="alert" className="mt-2 text-sm text-red-700">{t('pattern.hideError')}</p>}
    </div>
    <div className={`${styles.paper} ${styles.page}`}>
      <h3 className={styles.sub}>{t('insightShelf.evidence')}</h3>
      <EvidenceChart insight={insight} />
      <p className="mt-6 text-sm text-gray-700">{t('pattern.description')}</p>
    </div>
  </div>;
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
