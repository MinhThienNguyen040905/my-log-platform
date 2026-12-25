'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check, EyeOff, Info, Power, RefreshCw, TrendingDown, X } from 'lucide-react';
import { BookDialog } from '@/components/ui/bookshelf/BookDialog';
import { TitledShelf, titledCover } from '@/components/ui/bookshelf/TitledShelf';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';
import { formatDate, formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { getConsents, setConsent } from '@/features/user';
import {
  JOURNEY_CONSENT_VERSION, THINKING_PATTERNS_CONSENT, hideThinkingPattern, listThinkingPatterns, refreshThinkingPatterns,
  sendPatternFeedback, startPatternPlan, type NotReallyReason, type PatternList, type PatternProgress, type ThinkingPattern,
} from '../api/thinking-patterns';

const REASONS: NotReallyReason[] = ['NOT_LIKE_ME', 'DONT_WANT_TO_SEE', 'WRONG_QUOTE'];
const mainButton = `${styles.action} ${styles.main}`;
/** Starts the second shelf on other covers than the first. */
const COVER_OFFSET = 3;

/**
 * "Điều mình nhận ra về bạn" (spec/06, spec/15): thinking-habit books plus topic books (a topic that tends to come with
 * heavy or light writing, a good thing that went quiet). Off until the user opts in; users who agreed to the old
 * thinking-only text are asked once more before topic books appear. Every book asks instead of asserting.
 */
export function ThinkingPatternsShelf({ userId, bookId, onOpen, side }: {
  userId: string | null; bookId: string | null; onOpen: (id: string | null) => void; side?: ReactNode;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const patternsKey = ['thinkingPatterns', userId] as const;
  const consents = useQuery({ queryKey: ['thinkingPatterns', userId, 'consents'], queryFn: getConsents });
  const enabled = consents.data?.find((c) => c.type === THINKING_PATTERNS_CONSENT)?.granted === true;
  const aiEnabled = consents.data?.find((c) => c.type === 'AI_PROCESSING')?.granted === true;
  const patterns = useQuery({ queryKey: patternsKey, queryFn: listThinkingPatterns, enabled });

  const decide = useMutation({
    mutationFn: (granted: boolean) => setConsent(THINKING_PATTERNS_CONSENT, JOURNEY_CONSENT_VERSION, granted),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['thinkingPatterns', userId] }),
  });
  const refresh = useMutation({
    mutationFn: refreshThinkingPatterns,
    onSuccess: (list: PatternList) => queryClient.setQueryData(patternsKey, list),
  });
  const items = enabled ? patterns.data?.items ?? [] : [];
  const askAgain = enabled && patterns.data?.consentScope === 'THINKING_ONLY';
  const index = items.findIndex((item) => item.id === bookId);
  const open = items[index];
  const turnTo = (next?: ThinkingPattern) => next && (() => onOpen(next.id));
  const close = useCallback(() => onOpen(null), [onOpen]);
  const retry = (again: () => unknown) => <p role="alert">{t('thinking.loadError')}{' '}
    <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void again()}>{t('common.retry')}</button></p>;
  const enableButton = (idle: string) => <>
    {decide.isError && <p role="alert" className="font-bold">{t('thinking.enableError')}</p>}
    <button type="button" onClick={() => decide.mutate(true)} disabled={decide.isPending} className={mainButton}>
      <Power className="h-4 w-4" aria-hidden="true" />{t(decide.isPending ? 'thinking.enabling' : idle)}
    </button>
  </>;

  return <>
    <TitledShelf id="thinking-patterns-title" title={t('thinking.title')} side={side} onOpen={onOpen} coverOffset={COVER_OFFSET}
      books={items.map((item) => ({ id: item.id, title: item.name }))}
      action={enabled && <button type="button" onClick={() => refresh.mutate()} disabled={refresh.isPending} className={styles.action}>
        <RefreshCw className={`h-4 w-4 ${refresh.isPending ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
        {t(refresh.isPending ? 'thinking.refreshing' : 'thinking.refresh')}
      </button>}
      footer={enabled && <div className="flex flex-col items-start gap-2">
        {refresh.isError && <p role="alert" className="font-bold">{t('thinking.refreshError')}</p>}
        {askAgain && <div className="flex flex-col items-start gap-2 rounded-xl border-2 border-black bg-white p-4 text-black">
          <strong>{t('thinking.upgradeTitle')}</strong>
          <p>{t('thinking.upgradeBody')}</p>
          {enableButton('thinking.upgrade')}
        </div>}
        {items.length > 0 && <p>{t('notes.disclaimer')}</p>}
        {!askAgain && decide.isError && <p role="alert" className="font-bold">{t('thinking.feedbackError')}</p>}
        <button type="button" onClick={() => decide.mutate(false)} disabled={decide.isPending} className="min-h-11 cursor-pointer underline disabled:opacity-60">{t('thinking.disable')}</button>
      </div>}>
      {consents.isPending ? <p role="status">{t('common.loading')}</p>
        : consents.isError ? retry(consents.refetch)
          : !enabled ? <>
            <strong>{t('thinking.introTitle')}</strong>
            <p>{t('thinking.introBody')}</p>
            {!aiEnabled && <p className="flex gap-1.5 text-sm"><Info className="h-4 w-4 shrink-0" aria-hidden="true" />{t('thinking.needsAi')}</p>}
            {enableButton('thinking.enable')}
          </>
            : patterns.isPending ? <p role="status">{t('common.loading')}</p>
              : patterns.isError ? retry(patterns.refetch)
                : <><strong>{t('thinking.emptyTitle')}</strong><p>{t('thinking.emptyDescription')}</p></>}
    </TitledShelf>
    {open && <BookDialog bookId={open.id} label={open.name} cover={titledCover(index, COVER_OFFSET)} onClose={close}
      left={{ label: t('insightShelf.previous'), go: turnTo(items[index - 1]) }} right={{ label: t('insightShelf.next'), go: turnTo(items[index + 1]) }}>
      <PatternPages key={open.id} pattern={open} userId={userId} onHidden={close} />
    </BookDialog>}
  </>;
}

function PatternPages({ pattern, userId, onHidden }: { pattern: ThinkingPattern; userId: string | null; onHidden: () => void }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const queryClient = useQueryClient();
  const [choosingReason, setChoosingReason] = useState(false);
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
        <h3 className={styles.sub}>{t('insightShelf.yourTurn')}</h3>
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
