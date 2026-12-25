'use client';

import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useJournal } from '@/features/journal';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { formatDateRange } from '@/lib/date/format-date';
import { createReport, getReportAvailability, listReports, type ReportType } from '../api/reports';
import { useReportPolling } from '../hooks/use-report-polling';
import { lastFinishedPeriodStart, latestPerPeriod } from '../utils/report-highlights';
import { WeeklyBookshelf } from './WeeklyBookshelf';
import { WeeklyReportPrintView } from './WeeklyReportPrintView';

export function ReportsOverview({ type, timezone, journalDays, reportId, onSelect, action, mascot }: {
  type: ReportType; timezone: string; journalDays: number | null;
  reportId: string | null; onSelect: (id: string | null) => void;
  /** Extra control in the head of the weekly bookshelf. */
  action?: ReactNode;
  /** Stands beside the books of the weekly bookshelf. */
  mascot?: ReactNode;
}) {
  const weekly = type === 'WEEKLY';
  const { userId } = useJournal();
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const client = useQueryClient();
  const availability = useQuery({ queryKey: ['report-availability', userId], queryFn: getReportAvailability });
  const list = useInfiniteQuery({
    queryKey: ['reports', userId, type], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listReports({ type, limit: 50, cursor: pageParam ?? undefined }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const reports = latestPerPeriod(list.data?.pages.flatMap((page) => page.items) ?? [])
    .sort((a, b) => b.from.localeCompare(a.from));
  const create = useMutation({
    mutationFn: () => createReport(type),
    onSuccess: (report) => {
      void client.invalidateQueries({ queryKey: ['reports', userId] });
      // A new week appears on the shelf; only a click opens the book.
      if (!weekly) onSelect(report.id);
    },
    onError: () => { void availability.refetch(); },
  });
  const { mutate } = create;
  const requested = useRef(new Set<string>());
  const expected = lastFinishedPeriodStart(type, new Date(), timezone);
  const hasPeriod = reports.some((report) => report.from === expected);
  const canCreate = availability.isSuccess && availability.data.enabled && list.isSuccess
    && !hasPeriod && journalDays !== null && journalDays >= 3 && !reportId;
  useEffect(() => {
    const key = `${userId}|${type}|${expected}`;
    if (!canCreate || requested.current.has(key)) return;
    requested.current.add(key);
    mutate();
  }, [canCreate, userId, type, expected, mutate]);
  const selected = reportId ?? reports[0]?.id;

  // The shelf refreshes itself while a book is being prepared; an open book polls its own report.
  const { refetch, fetchNextPage } = list;
  const preparing = weekly && !reportId && availability.data?.enabled === true
    && reports.some((report) => report.status === 'PENDING' || report.status === 'PROCESSING');
  const polling = useReportPolling(preparing);
  useEffect(() => {
    if (!preparing || polling.timedOut) return;
    const timer = window.setInterval(() => void refetch(), 5000);
    return () => window.clearInterval(timer);
  }, [preparing, polling.timedOut, refetch]);
  const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);

  return <section aria-label={t(type === 'MONTHLY' ? 'overview.monthly' : 'overview.weekly')} className="flex flex-col gap-4">
    {!weekly && <p className="text-sm text-on-surface-variant">{t('overview.snapshotHint')}</p>}
    {availability.isError && <p role="alert">{t('overview.availabilityError')} <button className="underline" onClick={() => void availability.refetch()}>{t('common.retry')}</button></p>}
    {availability.data?.enabled === false && <p role="status">{t('overview.unavailable')}</p>}
    {list.isPending && <p role="status">{t('status.loadingReport')}</p>}
    {list.isError && <p role="alert">{t('insight.reportError')} <button className="underline" onClick={() => void list.refetch()}>{t('common.retry')}</button></p>}
    {create.isPending && <p role="status">{t('insight.reportCreating')}</p>}
    {create.isError && <p role="alert">{t('insight.reportCreateError')} <button className="underline" disabled={availability.data?.enabled !== true || create.isPending} onClick={() => create.mutate()}>{t('common.retry')}</button></p>}
    {preparing && polling.timedOut && <p role="status">{t('overview.waitingLong')} <button className="underline" onClick={() => { polling.restart(); void refetch(); }}>{t('common.retry')}</button></p>}
    {weekly && list.isSuccess && <WeeklyBookshelf reports={reports} reportId={reportId} onSelect={onSelect} action={action} mascot={mascot}
      hasMore={list.hasNextPage && !list.isFetchNextPageError} loadingMore={list.isFetchingNextPage} onLoadMore={loadMore}
      emptyText={create.isPending ? t('insight.reportCreating') : journalDays !== null && journalDays < 3 ? <p data-testid="insight-unlock-hint">{t('bookshelf.unlock', { count: 3 - journalDays })}</p> : t('bookshelf.empty')} />}
    {weekly && list.isFetchNextPageError && <button type="button" className="self-start underline" onClick={loadMore}>{t('overview.morePeriods')}</button>}
    {!weekly && reports.length > 0 && <label className="flex flex-wrap items-center gap-3 font-space text-sm font-bold">
      {t('overview.period')}
      <select aria-label={t('overview.period')} className="rounded-xl border-2 border-black bg-surface-card p-3" value={selected} onChange={(event) => onSelect(event.target.value)}>
        {reportId && !reports.some((report) => report.id === reportId) && <option value={reportId}>{t('overview.selectedReport')}</option>}
        {reports.map((report) => <option key={report.id} value={report.id}>{formatDateRange(report.from, report.to, locale)}</option>)}
      </select>
    </label>}
    {!weekly && list.hasNextPage && <button type="button" className="self-start underline" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('overview.morePeriods')}</button>}
    {weekly ? null : selected ? <WeeklyReportPrintView key={selected} id={selected} embedded /> : list.isSuccess && !create.isPending && <p>
      {journalDays !== null && journalDays < 3 ? t('insight.minimumDescription') : t('insight.noReports')}
    </p>}
    {!hasPeriod && reportId && availability.data?.enabled && (journalDays ?? 0) >= 3 && <button type="button" className="self-start underline" disabled={create.isPending} onClick={() => create.mutate()}>{t(type === 'MONTHLY' ? 'insight.reportCreateMonthly' : 'insight.reportCreateWeekly')}</button>}
  </section>;
}
