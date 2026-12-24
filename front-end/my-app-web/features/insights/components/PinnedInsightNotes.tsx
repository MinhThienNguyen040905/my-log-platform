'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { hideThinkingPattern, listThinkingPatterns, type ThinkingPattern } from '../api/thinking-patterns';

const PAPER = ['bg-(--theme-note-1)', 'bg-(--theme-note-2)', 'bg-(--theme-note-3)'];
const TILT = [-1.4, 1, -0.8];
/** The API cannot bring a hidden card back, so it is only told once the undo time is over. */
const UNDO_MS = 6000;

type Removal = { note: ThinkingPattern; timer: number };

/**
 * The "Điều mình nhận ra về bạn" cards (spec/06, spec/15; the server keeps at most three) as pinned paper notes.
 * Pulling the pin hides a card. Consent, quotes, feedback and plans stay on /insight. Render with key={userId}.
 */
export function PinnedInsightNotes({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [removed, setRemoved] = useState<string[]>([]);
  const [undoable, setUndoable] = useState<ThinkingPattern | null>(null);
  const pending = useRef<Removal | null>(null);
  const query = useQuery({ queryKey: ['thinkingPatterns', userId], queryFn: listThinkingPatterns });
  const { mutate, isError } = useMutation({
    mutationFn: (note: ThinkingPattern) => hideThinkingPattern(note.id),
    // Only marked stale: refetching here would shift the paper colours of the notes still on screen.
    onSuccess: () => client.invalidateQueries({ queryKey: ['thinkingPatterns', userId], refetchType: 'none' }),
    onError: (_error, note) => setRemoved((ids) => ids.filter((id) => id !== note.id)),
  });
  const items = query.data?.items ?? [];
  const notes = items.filter((item) => !removed.includes(item.id));
  const off = query.data?.consentScope === 'NONE';

  const commit = () => {
    const removal = pending.current;
    if (!removal) return;
    window.clearTimeout(removal.timer);
    pending.current = null;
    setUndoable(null);
    mutate(removal.note);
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
  // Leaving the weekly view keeps the choice instead of silently dropping it.
  useEffect(() => () => {
    const removal = pending.current;
    if (!removal) return;
    window.clearTimeout(removal.timer);
    pending.current = null;
    mutate(removal.note);
  }, [mutate]);

  return <section aria-labelledby="insight-notes-title">
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="insight-notes-title" className="font-hand text-3xl leading-tight">{t('notes.title')}</h2>
      {notes.length > 0 && <p className="text-sm text-on-surface-variant">{t('notes.pinHint')}</p>}
    </div>
    {query.isPending && <p role="status">{t('status.loadingAnalysis')}</p>}
    {query.isError && <p role="alert">{t('thinking.loadError')} <button type="button" className="underline" onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
    {isError && <p role="alert" className="mb-3 text-sm text-red-700">{t('notes.hideError')}</p>}
    <div role="status">
      {undoable && <p className="mb-2 flex w-fit flex-wrap items-center gap-x-4 border-2 border-black bg-white px-4 text-sm font-semibold">
        {t('notes.removed', { title: undoable.name })}
        <button type="button" className="min-h-11 cursor-pointer font-bold underline" onClick={undo}>{t('notes.undo')}</button>
      </p>}
    </div>
    {query.isSuccess && notes.length === 0 && !undoable && <div className="border-2 border-black bg-(--theme-note-1) p-5">
      <p>{t(off ? 'notes.off' : 'thinking.emptyDescription')}</p>
      {off && <Link href="/insight" className="mt-1 inline-flex min-h-11 items-center font-bold underline">{t('notes.turnOn')}</Link>}
    </div>}
    <div className="grid gap-x-7 gap-y-11 pt-6 md:grid-cols-2 lg:grid-cols-3">
      <AnimatePresence initial={false} mode="popLayout">
        {notes.map((note) => {
          const color = items.indexOf(note) % PAPER.length;
          return <Note key={note.id} note={note} paper={PAPER[color]} tilt={TILT[color]} onTakeDown={() => takeDown(note)} />;
        })}
      </AnimatePresence>
    </div>
    {notes.length > 0 && <p className="mt-6 text-sm text-on-surface-variant">{t('notes.disclaimer')}</p>}
  </section>;
}

function Note({ note, paper, tilt, onTakeDown, ref }: {
  note: ThinkingPattern; paper: string; tilt: number; onTakeDown: () => void; ref?: React.Ref<HTMLElement>;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const { locale } = useAppLanguage();
  const range = formatDateRange(note.from, note.to, locale);
  return <motion.article ref={ref} layout={!reduced} initial={{ opacity: 0, rotate: tilt }} animate={{ opacity: 1, rotate: tilt }}
    exit={{ opacity: 0, y: reduced ? 0 : 90, rotate: reduced ? tilt : tilt * 6 }} transition={{ duration: reduced ? 0 : 0.35 }}
    className={`relative flex flex-col gap-2 border-2 border-black px-5 pb-4 pt-9 shadow-[4px_5px_0_#111111] ${paper}`}>
    <button type="button" aria-label={t('notes.unpin', { title: note.name })} title={t('notes.unpinShort')} onClick={onTakeDown}
      className="group absolute -top-7 left-1/2 h-14 w-12 -translate-x-1/2 cursor-pointer px-1.5">
      <PushPin />
    </button>
    <h3 className="font-hand text-2xl leading-tight wrap-anywhere">{note.type === 'THINKING' ? t('thinking.cardTitle', { name: note.name }) : note.name}</h3>
    {note.topicLabel && <span className="w-fit border border-black bg-white px-2 text-xs font-bold wrap-anywhere">{t('thinking.topicLabel', { label: note.topicLabel })}</span>}
    <p className="leading-relaxed">{note.narrative}</p>
    <p className="text-xs">{note.type === 'THINKING'
      ? t('thinking.basis', { entries: note.entryCount, weeks: note.weekCount, range }) : t('thinking.topicBasis', { entries: note.entryCount, range })}</p>
    <Link href="/insight" className="mt-auto inline-flex min-h-11 w-fit items-center text-sm font-bold underline">{t('notes.open')}</Link>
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
