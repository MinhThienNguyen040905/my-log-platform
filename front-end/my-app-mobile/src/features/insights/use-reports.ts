import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createReport, getReportAvailability, listReports, type Report, type ReportType } from '@/features/overview/api';
import { ApiError } from '@/lib/api/client';
import { lastFinishedPeriodStart, newestFirst } from './report-summary';

const POLL_MS = 5000;
const POLL_LIMIT_MS = 120_000;
export const MIN_JOURNAL_DAYS = 3;

/**
 * Danh sách bản nhìn lại của một loại kỳ (spec UC-15): đọc bản đã lưu, tự yêu cầu kỳ vừa kết thúc một lần khi đủ
 * ngày viết, và hỏi lại trong lúc đang chuẩn bị. Dừng khi rời màn hoặc sau 2 phút.
 */
export function useReports({ type, timezone, journalDays, reportId }: {
  type: ReportType; timezone: string; journalDays: number | null; reportId?: string;
}) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [listError, setListError] = useState(false);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [createError, setCreateError] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const requested = useRef(new Set<string>());
  const run = useRef(0);

  const load = useCallback(async () => {
    const id = ++run.current;
    const [page, availability] = await Promise.all([
      listReports(undefined, type).catch(() => null), getReportAvailability().catch(() => null)]);
    if (id !== run.current) return;
    setListError(!page);
    setAvailabilityError(!availability);
    setEnabled(availability?.enabled ?? null);
    if (page) { setReports(newestFirst(page.items)); setCursor(page.nextCursor); }
  }, [type]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { run.current += 1; };
  }, [load]));

  const expected = lastFinishedPeriodStart(type, new Date(), timezone);
  const canCreate = enabled === true && !listError && !!reports && !reportId && journalDays !== null
    && journalDays >= MIN_JOURNAL_DAYS && !reports.some((report) => report.from === expected);
  const create = useCallback(async () => {
    setCreating(true); setCreateError(false);
    try {
      const created = await createReport(type);
      setReports((current) => newestFirst([created, ...(current ?? [])]));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 503) setEnabled(false);
      else setCreateError(true);
    } finally { setCreating(false); }
  }, [type]);
  useEffect(() => {
    if (!canCreate || requested.current.has(expected)) return;
    requested.current.add(expected);
    void Promise.resolve().then(create);
  }, [canCreate, expected, create]);

  const preparing = enabled === true && !!reports?.some((report) => ['PENDING', 'PROCESSING'].includes(report.status));
  useFocusEffect(useCallback(() => {
    if (!preparing || waitedLong) return;
    const id = run.current;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      // Chỉ cập nhật các kỳ mới nhất, giữ những kỳ cũ đã tải thêm.
      void listReports(undefined, type).then((page) => {
        if (id === run.current) setReports((current) => newestFirst([...page.items, ...(current ?? [])]));
      }).catch(() => {});
    }, POLL_MS);
    const limit = setTimeout(() => setWaitedLong(true), POLL_LIMIT_MS);
    return () => { clearInterval(timer); clearTimeout(limit); };
  }, [preparing, waitedLong, type]));

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const id = run.current;
    setLoadingMore(true); setMoreError(false);
    try {
      const page = await listReports(cursor, type);
      if (id !== run.current) return;
      setReports((current) => newestFirst([...(current ?? []), ...page.items]));
      setCursor(page.nextCursor);
    } catch { setMoreError(true); }
    finally { setLoadingMore(false); }
  };
  const retry = () => {
    requested.current.clear();
    setCreateError(false); setWaitedLong(false);
    void load();
  };
  const problem = listError ? 'Không thể tải bản nhìn lại.'
    : availabilityError ? 'Chưa kiểm tra được khả năng tạo bản nhìn lại.'
    : createError ? 'Chưa tạo được bản nhìn lại mới.'
    : preparing && waitedLong ? 'Bản nhìn lại đang mất nhiều thời gian hơn dự kiến. Bạn có thể kiểm tra lại sau.' : null;
  return { reports, hasMore: !!cursor, enabled, creating, loadingMore, moreError, problem, loadMore, retry };
}
