'use client';

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { formatDateRange } from '@/lib/date/format-date';
import type { Report } from '../api/reports';
import { bookCover, bookSize, groupShelves, shelfFlex, shelfKey, spineLabel, type Shelf, type ShelfUnit } from '../utils/bookshelf';
import { WeeklyBookDialog } from './WeeklyBookDialog';
import styles from '@/components/ui/bookshelf/bookshelf.module.css';

const WIDE = '(min-width: 1024px)';
const watchWidth = (notify: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

const slide = {
  enter: (direction: number) => ({ x: direction * 90, opacity: 0 }),
  rest: { x: 0, opacity: 1 },
  leave: (direction: number) => ({ x: direction * -90, opacity: 0 }),
};

/** Weekly reflections as books: one shelf per quarter (per month on narrow screens), newest on the left. */
export function WeeklyBookshelf({ reports, reportId, onSelect, hasMore, loadingMore, onLoadMore, emptyText, action, mascot }: {
  reports: Report[]; reportId: string | null; onSelect: (id: string | null) => void;
  hasMore: boolean; loadingMore: boolean; onLoadMore: () => void; emptyText: ReactNode; action?: ReactNode; mascot?: ReactNode;
}) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const reduced = useReducedMotion();
  const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(WIDE).matches, () => true);
  const unit: ShelfUnit = wide ? 'quarter' : 'month';
  // The first day of a week on the shelf the reader stopped at: survives switching between quarter and month.
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [direction, setDirection] = useState(1);

  const shelves = groupShelves(reports, unit);
  const openIndex = reports.findIndex((report) => report.id === reportId);
  const anchor = reports[openIndex] ?? reports.find((report) => report.id === anchorId) ?? reports[0];
  const shelfIndex = anchor ? shelves.findIndex((shelf) => shelf.key === shelfKey(anchor, unit)) : -1;
  const shelf = shelves[shelfIndex];

  // The oldest loaded shelf may be cut off by paging: complete it as soon as it is on screen.
  const needsMore = hasMore && !loadingMore && shelfIndex === shelves.length - 1;
  useEffect(() => { if (needsMore) onLoadMore(); }, [needsMore, onLoadMore]);

  const showShelf = (index: number) => {
    const next = shelves[index];
    if (!next) return;
    setDirection(index > shelfIndex ? 1 : -1);
    setAnchorId(next.reports[0].id);
  };
  const turnTo = (index: number) => {
    const next = reports[index];
    if (!next) return undefined;
    return () => { setDirection(index > openIndex ? 1 : -1); onSelect(next.id); };
  };
  const close = useCallback(() => { setAnchorId(reportId); onSelect(null); }, [onSelect, reportId]);

  const monthName = (year: number, month: number) => new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, 1)));
  const shelfName = (item: Shelf) => unit === 'quarter' ? t('bookshelf.quarter', { quarter: item.index, year: item.year })
    : `${monthName(item.year, item.index)}, ${item.year}`;
  const open = reports[openIndex];

  return <>
    <section className={styles.case} aria-labelledby="bookshelf-title">
      <div className={styles.head}>
        <h2 id="bookshelf-title" className={styles.title}>{t('bookshelf.title')}</h2>
        {(shelf || action) && <div className={styles.nav}>
          {shelf && <>
          <button type="button" aria-label={t('bookshelf.newerShelf')} disabled={shelfIndex <= 0} onClick={() => showShelf(shelfIndex - 1)}><ChevronLeft aria-hidden="true" /></button>
          <select aria-label={t('bookshelf.chooseShelf')} value={shelf.key} onChange={(event) => showShelf(shelves.findIndex((item) => item.key === event.target.value))}>
            {shelves.map((item) => <option key={item.key} value={item.key}>{shelfName(item)}</option>)}
          </select>
          <button type="button" aria-label={t('bookshelf.olderShelf')} disabled={shelfIndex >= shelves.length - 1} onClick={() => showShelf(shelfIndex + 1)}><ChevronRight aria-hidden="true" /></button>
          </>}
          {action}
        </div>}
      </div>
      <div className={styles.row}>
        <div className={styles.stage}>
          {!shelf && <div className={styles.empty}>{emptyText}</div>}
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            {shelf && <motion.div key={shelf.key} className={styles.books} data-testid="bookshelf-books" custom={direction} variants={slide}
              initial="enter" animate="rest" exit="leave" transition={{ duration: reduced ? 0 : 0.36, ease: [0.22, 0.8, 0.3, 1] }}>
              {groupShelves(shelf.reports, 'month').map((month) => <div key={month.key} className={styles.month} style={shelfFlex(month.reports.map((report) => bookSize(report).weight))}>
                {unit === 'quarter' && <h3>{monthName(month.year, month.index)}</h3>}
                <ul>{month.reports.map((report) => {
                  const pending = report.status === 'PENDING' || report.status === 'PROCESSING';
                  const range = formatDateRange(report.from, report.to, locale);
                  const { weight, height } = bookSize(report);
                  return <li key={report.id} style={shelfFlex([weight])}>
                    <button type="button" className={`${styles.spine} ${pending ? styles.pending : ''}`}
                      style={{ ...bookCover(report, report.id === reports[0].id), height }}
                      aria-label={t(pending ? 'bookshelf.openPending' : 'bookshelf.open', { range })} title={range}
                      onClick={() => onSelect(report.id)}>
                      <i /><span>{spineLabel(report)}</span><i />
                    </button>
                  </li>;
                })}</ul>
              </div>)}
            </motion.div>}
          </AnimatePresence>
        </div>
        {mascot && <div className={styles.mascot}>{mascot}</div>}
      </div>
      <div className={styles.board} />
    </section>
    {reportId && <WeeklyBookDialog id={reportId} label={open ? formatDateRange(open.from, open.to, locale) : t('overview.selectedReport')}
      cover={open ? bookCover(open, openIndex === 0) : { background: 'var(--theme-book-1)', color: '#111111' }}
      onOlder={openIndex >= 0 ? turnTo(openIndex + 1) : undefined} onNewer={openIndex > 0 ? turnTo(openIndex - 1) : undefined} onClose={close} />}
  </>;
}
