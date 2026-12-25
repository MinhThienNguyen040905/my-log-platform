'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check, EyeOff, TrendingDown, X } from 'lucide-react';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';
import { formatDate, formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import {
  hideThinkingPattern, sendPatternFeedback, startPatternPlan, type NotReallyReason, type PatternProgress, type ThinkingPattern,
} from '../api/thinking-patterns';

const REASONS: NotReallyReason[] = ['NOT_LIKE_ME', 'DONT_WANT_TO_SEE', 'WRONG_QUOTE'];
const mainButton = `${styles.action} ${styles.main}`;

/** The two pages behind a pinned note: what was noticed and the quotes, then feedback, the plan and its follow-up. */
export function ThinkingPatternPages({ pattern, userId, askReason = false, onHidden }: {
  pattern: ThinkingPattern; userId: string | null; askReason?: boolean; onHidden: () => void;
}) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const queryClient = useQueryClient();
  const [choosingReason, setChoosingReason] = useState(askReason);
  const refetch = () => queryClient.invalidateQueries({ queryKey: ['thinkingPatterns', userId] });
  const feedback = useMutation({
    mutationFn: ({ value, reason }: { value: 'CONFIRMED' | 'NOT_REALLY'; reason?: NotReallyReason }) =>
      sendPatternFeedback(pattern.id, value, reason),
    onSuccess: refetch,
  });
  const hide = useMutation({ mutationFn: () => hideThinkingPattern(pattern.id), onSuccess: () => { onHidden(); return refetch(); } });
  const plan = useMutation({
    mutationFn: () => startPatternPlan(pattern.id),
    onSuccess: () => Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ['selfCare', userId] })]),
  });
  const busy = feedback.isPending || hide.isPending;
  const confirmed = pattern.feedback === 'CONFIRMED';
  const thinking = pattern.type === 'THINKING';
  const range = formatDateRange(pattern.from, pattern.to, locale);

  return <div className={styles.pages}>
    <div className={`${styles.paper} ${styles.page}`}>
      <span className={styles.date}>{range}</span>
      <h2 className={styles.wrapTitle}><span>{thinking ? t('thinking.cardTitle', { name: pattern.name }) : pattern.name}</span></h2>
      {pattern.topicLabel && <p className="mt-3 w-fit rounded-lg border-2 border-black bg-(--theme-note-3) px-2.5 text-sm font-bold wrap-anywhere">{t('thinking.topicLabel', { label: pattern.topicLabel })}</p>}
      <p className="mt-4 text-lg font-semibold leading-relaxed">{pattern.narrative}</p>
      <p className="mt-2 text-sm text-gray-700">{thinking
        ? t('thinking.basis', { entries: pattern.entryCount, weeks: pattern.weekCount, range })
        : t('thinking.topicBasis', { entries: pattern.entryCount, range })}</p>
      {pattern.quotes.length > 0 && <>
        <h3 className={styles.sub}>{t('thinking.quotesLabel')}</h3>
        {pattern.quotes.map((quote) => <blockquote key={`${quote.date}-${quote.text}`} className={styles.quote}>
          “{quote.text}” <span className="block text-xs text-gray-700">{formatDate(quote.date, locale)}</span>
        </blockquote>)}
      </>}
    </div>
    <div className={`${styles.paper} ${styles.page}`}>
      {!confirmed && <>
        <h3 className={styles.sub}>{t('notes.yourTurn')}</h3>
        {!choosingReason ? <div className={styles.actions}>
          <button type="button" disabled={busy} onClick={() => feedback.mutate({ value: 'CONFIRMED' })} className={mainButton}>
            <Check className="h-4 w-4" aria-hidden="true" />{t('thinking.confirm')}
          </button>
          <button type="button" disabled={busy} onClick={() => setChoosingReason(true)} className={styles.action}>
            <X className="h-4 w-4" aria-hidden="true" />{t('thinking.notReally')}
          </button>
          <button type="button" disabled={busy} onClick={() => hide.mutate()} className={styles.action}>
            <EyeOff className="h-4 w-4" aria-hidden="true" />{t(thinking ? 'thinking.hide' : 'thinking.hideCard')}
          </button>
        </div> : <fieldset disabled={busy}>
          <legend className="mb-2 text-sm font-bold">{t('thinking.reasonTitle')}</legend>
          <div className={styles.actions}>
            {REASONS.map((reason) => <button key={reason} type="button" onClick={() => feedback.mutate({ value: 'NOT_REALLY', reason })} className={styles.action}>
              {t(`thinking.reasons.${reason}`)}
            </button>)}
            <button type="button" onClick={() => feedback.mutate({ value: 'NOT_REALLY' })} className="min-h-11 cursor-pointer text-sm underline disabled:opacity-60">{t('thinking.skipReason')}</button>
          </div>
        </fieldset>}
        {(feedback.isError || hide.isError) && <p role="alert" className="mt-2 text-sm text-red-700">{t('thinking.feedbackError')}</p>}
      </>}
      {confirmed && <>
        <h3 className={styles.sub}>{t('thinking.stepsTitle')}</h3>
        <ol className="mb-4 flex flex-col gap-2">
          {pattern.steps.map((step, i) => <li key={step}><strong>{t('thinking.week', { n: i + 1 })}:</strong> {step}</li>)}
        </ol>
        {pattern.planGoalId ? <p className="text-sm font-bold">{t('thinking.planRunning')}</p>
          : <button type="button" onClick={() => plan.mutate()} disabled={plan.isPending} className={mainButton}>{t(plan.isPending ? 'thinking.startingPlan' : 'thinking.startPlan')}</button>}
        {plan.isError && <p role="alert" className="mt-2 text-sm text-red-700">{t('thinking.planError')}</p>}
      </>}
      {pattern.progress && <div className="mt-6"><ProgressNote progress={pattern.progress} /></div>}
      {!pattern.contentReviewed && <p className="mt-6 text-sm text-gray-700"><strong>{t('thinking.draftBadge')}.</strong> {t('thinking.draftHint')}</p>}
      <p className="mt-3 text-sm text-gray-700">{t('thinking.description')}</p>
    </div>
  </div>;
}

/** Before/after follow-up of a plan (spec/15 §4). The server writes the message; it never claims the plan caused it. */
function ProgressNote({ progress }: { progress: PatternProgress }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  return (
    <section className="bg-white rounded-xl border border-black p-3 flex flex-col gap-1.5" aria-label={t('thinking.progressTitle')}>
      <p className="font-space text-xs font-bold flex items-center gap-1.5">
        <TrendingDown className="w-4 h-4" aria-hidden="true" />{t('thinking.progressTitle')}
        <span className="px-2 py-0.5 rounded-full border border-black bg-paper-warm text-[10px]">{t(`thinking.verdict.${progress.verdict}`)}</span>
      </p>
      <p className="text-sm">{progress.message}</p>
      {progress.verdict !== 'CHUA_DU' && (
        <p className="text-xs text-gray-600">
          {t('thinking.progressCounts', {
            beforeHits: progress.before.hits, beforeTotal: progress.before.total,
            afterHits: progress.after.hits, afterTotal: progress.after.total,
          })}
        </p>
      )}
      <p className="text-[11px] text-gray-600">
        {progress.final ? t('thinking.progressFinal') : t('thinking.progressChecked', { date: formatDate(progress.checkedOn, locale) })}
      </p>
    </section>
  );
}
