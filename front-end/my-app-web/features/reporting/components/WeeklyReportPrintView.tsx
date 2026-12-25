'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useJournal } from '@/features/journal';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { getRegenerationAllowance, getReport, getReportAvailability, regenerateReport, type Report } from '../api/reports';
import { useReportPolling } from '../hooks/use-report-polling';
import { downloadReportCsv } from '../utils/download-report-csv';
import { formatDay } from '../utils/report-highlights';
import { WeeklyBookPages } from './WeeklyBookPages';
import { ReportDetailContent } from './ReportDetailContent';
import bookStyles from '@/components/ui/bookshelf/bookshelf.module.css';
import { useTranslation } from 'react-i18next';
import { formatDateRange } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';

/** Detail page of a weekly or monthly reflection ("Nhìn lại"); also the print/PDF view. `book` lays it out as open pages. */
export function WeeklyReportPrintView({ id, embedded = false, book = false }: { id: string; embedded?: boolean; book?: boolean }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const { userId } = useJournal();
  const router = useRouter();
  const queryClient = useQueryClient();
  const availability = useQuery({ queryKey: ['report-availability', userId], queryFn: getReportAvailability });
  const generationEnabled = availability.isSuccess && availability.data.enabled;
  const cachedReport = queryClient.getQueryData<Report>(['report', userId, id]);
  const polling = useReportPolling(generationEnabled && !!cachedReport && ['PENDING', 'PROCESSING'].includes(cachedReport.status));
  const reportQuery = useQuery({
    queryKey: ['report', userId, id],
    queryFn: () => getReport(id),
    refetchInterval: (query) => generationEnabled && !polling.timedOut && query.state.status !== 'error' && query.state.data && ['PENDING', 'PROCESSING'].includes(query.state.data.status) ? 5000 : false,
  });
  // One regeneration per user per week: the button unlocks again next Monday (profile timezone).
  const allowanceQuery = useQuery({ queryKey: ['report-regeneration', userId], queryFn: getRegenerationAllowance });
  const regenerate = useMutation({
    mutationFn: () => regenerateReport(id),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void queryClient.invalidateQueries({ queryKey: ['report-regeneration', userId] });
      router.push(embedded ? `/dashboard?view=${created.type === 'MONTHLY' ? 'monthly' : 'weekly'}&report=${created.id}` : `/reports/${created.id}/print`);
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['report-regeneration', userId] });
      void availability.refetch();
    },
  });
  const regenerationUsed = allowanceQuery.data?.available === false;
  const reopensOn = allowanceQuery.data ? formatDay(allowanceQuery.data.availableFrom, locale) : '';
  const report = reportQuery.data ?? null;
  const monthly = report?.type === 'MONTHLY';
  const error = reportQuery.error instanceof Error ? (locale === 'en' ? t('status.reportError') : reportQuery.error.message) : null;

  const toolbar = <div className={`no-print flex flex-wrap items-center justify-between gap-3 ${book ? '' : 'mb-6'}`}>
      {!embedded && <Link href={`/dashboard?view=${monthly ? 'monthly' : 'weekly'}&report=${id}`} className="text-sm font-bold underline">{t('report.back')}</Link>}
      {report?.status === 'READY' && <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => regenerate.mutate()}
          disabled={regenerate.isPending || !allowanceQuery.data || regenerationUsed || !generationEnabled}
          aria-describedby={regenerationUsed ? 'report-regenerate-used' : undefined}
          className="inline-flex items-center gap-1.5 rounded-lg border-2 border-black bg-white px-4 py-2 text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed">
          <RefreshCw className={`h-4 w-4 ${regenerate.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />{t('report.regenerate')}
        </button>
        <button type="button" onClick={() => downloadReportCsv(report)} className="rounded-lg border-2 border-black bg-white px-4 py-2 text-sm font-bold">{t('report.csv')}</button>
        {embedded ? <Link href={`/reports/${id}/print`} className="rounded-lg border-2 border-black bg-primary-container px-4 py-2 text-sm font-bold">{t('report.print')}</Link>
          : <button type="button" onClick={() => window.print()} className="rounded-lg border-2 border-black bg-primary-container px-4 py-2 text-sm font-bold">{t('report.print')}</button>}
      </div>}
    </div>;

  return <div className={embedded ? 'flex flex-col gap-4' : 'mx-auto max-w-4xl px-4 py-8'}>
    {!book && toolbar}
    {!embedded && availability.data?.enabled === false && <p role="status">{t('overview.unavailable')}</p>}
    {availability.isError && <p role="alert">{t('overview.availabilityError')} <button className="underline" onClick={() => void availability.refetch()}>{t('common.retry')}</button></p>}
    {report?.status === 'READY' && regenerationUsed && (
      <p id="report-regenerate-used" className="no-print mb-4 text-sm text-gray-700">{t('report.regenerateUsed', { date: reopensOn })}</p>
    )}
    {regenerate.isError && !regenerationUsed && <p role="alert" className="no-print mb-4 text-sm text-red-700">{regenerate.error.message || t('report.regenerateError')}</p>}
    {reportQuery.isPending && <p role="status">{t('status.loadingReport')}</p>}
    {error && <p role="alert" className="text-red-700">{error} <button type="button" className="underline" onClick={() => void reportQuery.refetch()}>{t('common.retry')}</button></p>}
    {report && book && report.status === 'READY' && <WeeklyBookPages report={report} />}
    {report && !(book && report.status === 'READY') && <article className={book ? `${bookStyles.paper} ${bookStyles.sheet} flex flex-col gap-6` : 'print-container rounded-2xl border-2 border-black bg-white p-6 sm:p-10 flex flex-col gap-6'}>
      <header>
        {embedded ? <h2 className="font-space text-2xl font-extrabold">{monthly ? t('report.titleMonthly') : t('report.title')}</h2>
          : <h1 className="font-space text-2xl font-extrabold">{monthly ? t('report.titleMonthly') : t('report.title')}</h1>}
        <p className="mt-2 text-sm">{formatDateRange(report.from, report.to, locale)} · {report.timezone} · {t('report.sample')} {report.sampleSize} {t('report.days')}
          {report.version > 1 && <> · {t('report.version', { version: report.version })}</>}</p>
      </header>
      {report.status === 'READY'
        ? <ReportDetailContent report={report} />
        : ['FAILED', 'DEAD'].includes(report.status) ? <p role="alert">{t('report.failed')}</p>
          : <p role="status">{availability.data?.enabled === false ? t('overview.unavailable') : polling.timedOut ? t('overview.waitingLong') : t('report.processing')}</p>}
      {polling.timedOut && <button type="button" className="no-print self-start underline" onClick={() => { polling.restart(); void reportQuery.refetch(); void availability.refetch(); }}>{t('common.retry')}</button>}
    </article>}
    {book && toolbar}
  </div>;
}
