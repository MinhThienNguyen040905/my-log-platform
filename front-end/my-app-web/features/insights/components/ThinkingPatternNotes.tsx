'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Info, Power, RefreshCw } from 'lucide-react';
import { BookDialog } from '@/components/ui/bookshelf/BookDialog';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';
import { formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { getConsents, setConsent } from '@/features/user';
import {
  JOURNEY_CONSENT_VERSION, THINKING_PATTERNS_CONSENT, hideThinkingPattern, listThinkingPatterns, refreshThinkingPatterns,
  sendPatternFeedback, type PatternList, type ThinkingPattern,
} from '../api/thinking-patterns';
import { ThinkingPatternPages } from './ThinkingPatternBook';

const PAPER = ['var(--theme-note-1)', 'var(--theme-note-2)', 'var(--theme-note-3)'];
const TILT = [-1.4, 1, -0.8];
/** The API cannot bring a hidden card back, so it is only told once the undo time is over. */
const UNDO_MS = 6000;
const mainButton = `${styles.action} ${styles.main}`;

type Removal = { note: ThinkingPattern; timer: number };

/**
 * The "Điều mình nhận ra về bạn" cards (spec/06, spec/15; the server keeps at most three) as pinned paper notes.
 * Pulling the pin hides a card; opening one shows its quotes, feedback and plan. Off until the user opts in, and users
 * who agreed to the old thinking-only text are asked once more. Render with key={userId}.
 */
export function ThinkingPatternNotes({ userId, bookId, onOpen }: {
  userId: string | null; bookId: string | null; onOpen: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const listKey = ['thinkingPatterns', userId] as const;
  const [removed, setRemoved] = useState<string[]>([]);
  const [undoable, setUndoable] = useState<ThinkingPattern | null>(null);
  const [reasonFor, setReasonFor] = useState<string | null>(null);
  const pending = useRef<Removal | null>(null);

  const consents = useQuery({ queryKey: ['thinkingPatterns', userId, 'consents'], queryFn: getConsents });
  const enabled = consents.data?.find((c) => c.type === THINKING_PATTERNS_CONSENT)?.granted === true;
  const aiEnabled = consents.data?.find((c) => c.type === 'AI_PROCESSING')?.granted === true;
  const patterns = useQuery({ queryKey: listKey, queryFn: listThinkingPatterns, enabled });
  const decide = useMutation({
    mutationFn: (granted: boolean) => setConsent(THINKING_PATTERNS_CONSENT, JOURNEY_CONSENT_VERSION, granted),
    onSuccess: () => client.invalidateQueries({ queryKey: listKey }),
  });
  const refresh = useMutation({
    mutationFn: refreshThinkingPatterns,
    onSuccess: (list: PatternList) => client.setQueryData(listKey, list),
  });
  const confirm = useMutation({
    mutationFn: (id: string) => sendPatternFeedback(id, 'CONFIRMED'),
    onSuccess: () => client.invalidateQueries({ queryKey: listKey }),
  });
  const { mutate: hide, isError: hideFailed } = useMutation({
    mutationFn: (note: ThinkingPattern) => hideThinkingPattern(note.id),
    // Only marked stale: refetching here would shift the paper colours of the notes still on screen.
    onSuccess: () => client.invalidateQueries({ queryKey: ['thinkingPatterns', userId], refetchType: 'none' }),
    onError: (_error, note) => setRemoved((ids) => ids.filter((id) => id !== note.id)),
  });

  const items = enabled ? patterns.data?.items ?? [] : [];
  const notes = items.filter((item) => !removed.includes(item.id));
  const askAgain = enabled && patterns.data?.consentScope === 'THINKING_ONLY';
  const index = notes.findIndex((note) => note.id === bookId);
  const open = notes[index];

  const commit = () => {
    const removal = pending.current;
    if (!removal) return;
    window.clearTimeout(removal.timer);
    pending.current = null;
    setUndoable(null);
    hide(removal.note);
  };
  const takeDown = (note: ThinkingPattern) => {
    commit();
    setRemoved((current) => [...current, note.id]);
    setUndoable(note);
    pending.current = { note, timer: window.setTimeout(commit, UNDO_MS) };
  };
  const undo = () => {
    const removal = pending.current;
    if (!removal) return;
    window.clearTimeout(removal.timer);
    pending.current = null;
    setUndoable(null);
    setRemoved((current) => current.filter((id) => id !== removal.note.id));
  };
  // Leaving the page keeps the choice instead of silently dropping it.
  useEffect(() => () => {
    const removal = pending.current;
    if (!removal) return;
    window.clearTimeout(removal.timer);
    pending.current = null;
    hide(removal.note);
  }, [hide]);

  const close = useCallback(() => { setReasonFor(null); onOpen(null); }, [onOpen]);
  const turnTo = (next?: ThinkingPattern) => next && (() => { setReasonFor(null); onOpen(next.id); });
  const retry = (again: () => unknown) => <p role="alert">{t('thinking.loadError')}{' '}
    <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void again()}>{t('common.retry')}</button></p>;
  const enableButton = (idle: string) => <>
    {decide.isError && <p role="alert" className="font-bold">{t('thinking.enableError')}</p>}
    <button type="button" onClick={() => decide.mutate(true)} disabled={decide.isPending} className={mainButton}>
      <Power className="h-4 w-4" aria-hidden="true" />{t(decide.isPending ? 'thinking.enabling' : idle)}
    </button>
  </>;
  /** What stands on the board while there are no notes to pin. */
  const message = (): ReactNode => {
    if (consents.isPending) return <p role="status">{t('common.loading')}</p>;
    if (consents.isError) return retry(consents.refetch);
    if (!enabled) return <>
      <strong className="font-hand text-2xl font-normal leading-tight">{t('thinking.introTitle')}</strong>
      <p>{t('thinking.introBody')}</p>
      {!aiEnabled && <p className="flex gap-1.5 text-sm"><Info className="h-4 w-4 shrink-0" aria-hidden="true" />{t('thinking.needsAi')}</p>}
      {enableButton('thinking.enable')}
    </>;
    if (patterns.isPending) return <p role="status">{t('common.loading')}</p>;
    if (patterns.isError) return retry(patterns.refetch);
    if (notes.length > 0 || undoable) return null;
    return <>
      <strong className="font-hand text-2xl font-normal leading-tight">{t('thinking.emptyTitle')}</strong>
      <p>{t('thinking.emptyDescription')}</p>
    </>;
  };
  const said = message();

  return <section aria-labelledby="insight-notes-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div>
        <h2 id="insight-notes-title" className="font-hand text-3xl leading-tight">{t('notes.title')}</h2>
        {notes.length > 0 && <p className="text-sm text-on-surface-variant">{t('notes.pinHint')}</p>}
      </div>
      {enabled && <button type="button" onClick={() => refresh.mutate()} disabled={refresh.isPending} className={styles.action}>
        <RefreshCw className={`h-4 w-4 ${refresh.isPending ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
        {t(refresh.isPending ? 'thinking.refreshing' : 'thinking.refresh')}
      </button>}
    </div>
    {refresh.isError && <p role="alert" className="mb-3 text-sm text-red-700">{t('thinking.refreshError')}</p>}
    {hideFailed && <p role="alert" className="mb-3 text-sm text-red-700">{t('notes.hideError')}</p>}
    {confirm.isError && <p role="alert" className="mb-3 text-sm text-red-700">{t('thinking.feedbackError')}</p>}
    <div role="status">
      {undoable && <p className="mb-2 flex w-fit flex-wrap items-center gap-x-4 border-2 border-black bg-white px-4 text-sm font-semibold">
        {t('notes.removed', { title: undoable.name })}
        <button type="button" className="min-h-11 cursor-pointer font-bold underline" onClick={undo}>{t('notes.undo')}</button>
      </p>}
    </div>
    {said && <div className="flex max-w-2xl flex-col items-start gap-2.5 border-2 border-black bg-(--theme-note-1) p-5 shadow-[4px_5px_0_#111111]">{said}</div>}
    <div className="grid gap-x-7 gap-y-11 pt-6 md:grid-cols-2 lg:grid-cols-3 empty:hidden">
      <AnimatePresence initial={false} mode="popLayout">
        {notes.map((note) => {
          const color = items.indexOf(note) % PAPER.length;
          return <Note key={note.id} note={note} paper={PAPER[color]} tilt={TILT[color]} busy={confirm.isPending}
            onTakeDown={() => takeDown(note)} onOpen={() => { setReasonFor(null); onOpen(note.id); }}
            onConfirm={() => confirm.mutate(note.id, { onSuccess: () => onOpen(note.id) })}
            onNotReally={() => { setReasonFor(note.id); onOpen(note.id); }} />;
        })}
      </AnimatePresence>
    </div>
    {askAgain && <div className="mt-6 flex max-w-2xl flex-col items-start gap-2 border-2 border-black bg-white p-4">
      <strong>{t('thinking.upgradeTitle')}</strong>
      <p>{t('thinking.upgradeBody')}</p>
      {enableButton('thinking.upgrade')}
    </div>}
    {enabled && <div className="mt-5 flex flex-wrap items-center gap-x-5 text-sm text-on-surface-variant">
      {notes.length > 0 && <p>{t('notes.disclaimer')}</p>}
      {!askAgain && decide.isError && <p role="alert" className="font-bold">{t('thinking.feedbackError')}</p>}
      <button type="button" onClick={() => decide.mutate(false)} disabled={decide.isPending} className="min-h-11 cursor-pointer underline disabled:opacity-60">{t('thinking.disable')}</button>
    </div>}
    {open && <BookDialog bookId={open.id} label={open.name} cover={{ background: PAPER[items.indexOf(open) % PAPER.length], color: '#111111' }} onClose={close}
      left={{ label: t('notes.previous'), go: turnTo(notes[index - 1]) }} right={{ label: t('notes.next'), go: turnTo(notes[index + 1]) }}>
      <ThinkingPatternPages key={open.id} pattern={open} userId={userId} askReason={reasonFor === open.id} onHidden={close} />
    </BookDialog>}
  </section>;
}

function Note({ note, paper, tilt, busy, onTakeDown, onOpen, onConfirm, onNotReally, ref }: {
  note: ThinkingPattern; paper: string; tilt: number; busy: boolean;
  onTakeDown: () => void; onOpen: () => void; onConfirm: () => void; onNotReally: () => void; ref?: Ref<HTMLElement>;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const { locale } = useAppLanguage();
  const range = formatDateRange(note.from, note.to, locale);
  return <motion.article ref={ref} layout={!reduced} initial={{ opacity: 0, rotate: tilt }} animate={{ opacity: 1, rotate: tilt }}
    exit={{ opacity: 0, y: reduced ? 0 : 90, rotate: reduced ? tilt : tilt * 6 }} transition={{ duration: reduced ? 0 : 0.35 }}
    style={{ background: paper }} className="relative flex flex-col gap-2 border-2 border-black px-5 pb-4 pt-9 shadow-[4px_5px_0_#111111]">
    <button type="button" aria-label={t('notes.unpin', { title: note.name })} title={t('notes.unpinShort')} onClick={onTakeDown}
      className="group absolute -top-7 left-1/2 h-14 w-12 -translate-x-1/2 cursor-pointer px-1.5">
      <PushPin />
    </button>
    <h3 className="font-hand text-2xl leading-tight wrap-anywhere">{note.type === 'THINKING' ? t('thinking.cardTitle', { name: note.name }) : note.name}</h3>
    {note.topicLabel && <span className="w-fit border border-black bg-white px-2 text-xs font-bold wrap-anywhere">{t('thinking.topicLabel', { label: note.topicLabel })}</span>}
    <p className="font-medium leading-relaxed">{note.narrative}</p>
    <p className="text-xs">{note.type === 'THINKING'
      ? t('thinking.basis', { entries: note.entryCount, weeks: note.weekCount, range }) : t('thinking.topicBasis', { entries: note.entryCount, range })}</p>
    <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 pt-2">
      {note.feedback === 'CONFIRMED'
        ? <button type="button" className={mainButton} onClick={onOpen}>{t('notes.openPlan')}</button>
        : <>
          <button type="button" className={styles.action} disabled={busy} onClick={onConfirm}>{t('thinking.confirm')}</button>
          <button type="button" className={styles.action} disabled={busy} onClick={onNotReally}>{t('thinking.notReally')}</button>
        </>}
      <button type="button" className="min-h-11 cursor-pointer text-sm font-bold underline" aria-label={`${t('notes.open')}: ${note.name}`} onClick={onOpen}>{t('notes.open')}</button>
    </div>
  </motion.article>;
}

function PushPin() {
  const line = { stroke: '#111111', strokeWidth: 2.5 };
  return <svg viewBox="0 0 40 50" aria-hidden="true" className="block w-full overflow-visible transition-transform duration-200 group-hover:-translate-y-1.5 group-hover:rotate-12 motion-reduce:transition-none">
    <path d="M20 27 17 47" {...line} strokeWidth={3} strokeLinecap="round" />
    <ellipse cx="21" cy="25" rx="13" ry="6" fill="#C93F3F" {...line} />
    <path d="M14 24 16 11H27L28 24Z" fill="#FF6B6B" {...line} />
    <ellipse cx="21.5" cy="10" rx="10" ry="6" fill="#FF6B6B" {...line} />
  </svg>;
}
