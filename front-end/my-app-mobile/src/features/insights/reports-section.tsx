import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, PaperCard } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import { ApiError } from '@/lib/api/client';
import { createReport, getDashboard, getReport, getReportAvailability, listReports, type Report, type ReportType } from '@/features/overview/api';
import { lastFinishedPeriodStart, latestPerPeriod } from './report-summary';
import { ReportContent } from './report-content';

/** Saved snapshots live on Overview; route params preserve the selected period. */
export function ReportsSection({ type, timezone, reportId, onSelect }: {
  type: ReportType; timezone: string; reportId?: string; onSelect: (id: string) => void;
}) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [journalDays, setJournalDays] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requested = useRef(new Set<string>());
  const selection = useRef(reportId);
  useEffect(() => { selection.current = reportId; }, [reportId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function load() {
      setError(null); setAvailabilityError(false); setBusy(false);
      try {
        const [page, history, availability] = await Promise.all([
          listReports(undefined, type), getDashboard('90d').catch(() => null), getReportAvailability().catch(() => null),
        ]);
        if (!active) return;
        const latest = latestPerPeriod(page.items).sort((a, b) => b.from.localeCompare(a.from));
        const days = history?.timeline.filter((day) => day.journalCount > 0).length ?? null;
        setReports(latest); setCursor(page.nextCursor); setJournalDays(days);
        setHistoryError(!history);
        setEnabled(availability?.enabled ?? null); setAvailabilityError(!availability);
        const expected = lastFinishedPeriodStart(type, new Date(), timezone);
        const requestKey = `${expected}|${attempt}`;
        if (availability?.enabled && days !== null && days >= 3 && !selection.current && !latest.some((report) => report.from === expected) && !requested.current.has(requestKey)) {
          requested.current.add(requestKey); setBusy(true);
          try {
            const created = await createReport(type);
            if (!active) return;
            setReports(latestPerPeriod([created, ...latest])); onSelect(created.id);
          } catch (cause) {
            if (active) {
              if (cause instanceof ApiError && cause.status === 503) {
                setEnabled(false); setError('Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.');
              } else setError(cause instanceof Error ? cause.message : 'Chưa tạo được bản nhìn lại.');
            }
          } finally { if (active) setBusy(false); }
        }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Không thể tải bản nhìn lại.'); }
    }
    void load();
    return () => { active = false; };
  }, [type, timezone, onSelect, attempt]));

  const loadMore = async () => {
    if (!cursor || busy) return;
    setBusy(true);
    try {
      const page = await listReports(cursor, type);
      setReports((current) => latestPerPeriod([...(current ?? []), ...page.items]).sort((a, b) => b.from.localeCompare(a.from))); setCursor(page.nextCursor);
    } catch { setError('Chưa tải được các kỳ trước.'); }
    finally { setBusy(false); }
  };
  const selected = reportId ?? reports?.[0]?.id;
  return <View style={styles.stack}>
    <AppText variant="caption">Bản nhìn lại lưu số liệu của kỳ đã kết thúc, theo múi giờ hồ sơ.</AppText>
    {enabled === false ? <AppText>Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.</AppText> : null}
    {availabilityError ? <AppText accessibilityRole="alert">Chưa kiểm tra được khả năng tạo bản nhìn lại.</AppText> : null}
    {historyError ? <AppText accessibilityRole="alert">Chưa tải được số ngày viết để tạo bản nhìn lại mới.</AppText> : null}
    {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
    {error || availabilityError || historyError ? <AppButton title="Thử lại" variant="secondary" onPress={() => { requested.current.clear(); setAttempt((value) => value + 1); }} /> : null}
    {!reports && !error ? <AppText>Đang tải…</AppText> : null}
    {busy ? <AppText accessibilityLiveRegion="polite">Đang chuẩn bị…</AppText> : null}
    {reports?.length ? <View style={styles.stack}>
      <AppText variant="heading">Kỳ nhìn lại</AppText>
      <View style={styles.periods}>{reports.map((report) => <Chip key={report.id}
        label={`${formatShortDay(report.from)} – ${formatShortDay(report.to)}`} selected={selected === report.id}
        onPress={() => onSelect(report.id)} />)}</View>
    </View> : null}
    {cursor ? <AppButton title="Xem thêm kỳ cũ" variant="secondary" disabled={busy} onPress={() => void loadMore()} /> : null}
    {selected ? <ReportPreview key={selected} id={selected} /> : reports && !busy ? <AppText variant="caption">
      {journalDays !== null && journalDays < 3 ? 'Viết nhật ký ít nhất 3 ngày để có bản nhìn lại đầu tiên.' : 'Chưa có bản nhìn lại nào.'}
    </AppText> : null}
  </View>;
}

function ReportPreview({ id }: { id: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let loading = false;
    const deadline = Date.now() + 120_000;
    async function load() {
      if (!active || loading) return;
      loading = true;
      try {
        const [value, availability] = await Promise.all([getReport(id), getReportAvailability().catch(() => null)]);
        if (!active) return;
        setReport(value); setMessage(null);
        if (['PENDING', 'PROCESSING'].includes(value.status)) {
          if (!availability?.enabled) setMessage(availability ? 'Tạm thời chưa thể tạo bản nhìn lại.' : 'Chưa kiểm tra được khả năng tạo bản nhìn lại.');
          else if (Date.now() >= deadline) setMessage('Bản nhìn lại đang mất nhiều thời gian hơn dự kiến. Bạn có thể kiểm tra lại sau.');
          else if (AppState.currentState === 'active') timer = setTimeout(() => void load(), 4000);
        }
      } catch { if (active) setMessage('Không thể tải bản nhìn lại.'); }
      finally { loading = false; }
    }
    void load();
    const subscription = AppState.addEventListener('change', (state) => {
      clearTimeout(timer);
      if (state === 'active') void load();
    });
    return () => { active = false; clearTimeout(timer); subscription.remove(); };
  // `attempt` deliberately restarts the focused polling session after an explicit retry.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]));
  return <View style={styles.stack}>
    {message ? <><AppText accessibilityRole="alert">{message}</AppText>
      <AppButton title="Kiểm tra lại" variant="secondary" onPress={() => setAttempt((value) => value + 1)} /></> : null}
    {report ? <>
      <AppText variant="heading">{formatShortDay(report.from)} – {formatShortDay(report.to)}</AppText>
      <AppText variant="caption">Múi giờ: {report.timezone}</AppText>
      {report.status === 'READY' ? <><ReportContent report={report} />
        <AppButton title="Tạo lại / Tải CSV / Lưu PDF" variant="secondary"
          onPress={() => router.push({ pathname: '/report/[id]', params: { id } })} /></>
        : ['FAILED', 'DEAD'].includes(report.status) ? <PaperCard><AppText>Bản nhìn lại chưa được tạo thành công.</AppText></PaperCard>
          : !message ? <AppText accessibilityLiveRegion="polite">Đang chuẩn bị bản nhìn lại…</AppText> : null}
    </> : !message ? <AppText>Đang tải bản nhìn lại…</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({ stack: { gap: Spacing.three }, periods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two } });
