import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, PaperCard } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { getReport, getReportAvailability, type Report } from '@/features/overview/api';
import { formatMonth, formatShortDay } from '@/lib/date';
import { ReportContent } from './report-content';
import { MIN_JOURNAL_DAYS, useReports } from './use-reports';

/** Chọn tháng và đọc bản đã lưu; tham số route giữ tháng đang xem. */
export function MonthlyReports({ timezone, journalDays, daysError, onRetryDays, reportId, onSelect }: {
  timezone: string; journalDays: number | null; daysError: boolean; onRetryDays: () => void;
  reportId?: string; onSelect: (id: string) => void;
}) {
  const months = useReports({ type: 'MONTHLY', timezone, journalDays, reportId });
  const { reports } = months;
  const selected = reportId ?? reports?.[0]?.id;
  return <View style={styles.stack}>
    {months.enabled === false ? <AppText>Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.</AppText> : null}
    {daysError ? <>
      <AppText accessibilityRole="alert">Chưa tải được số ngày viết để tạo bản nhìn lại mới.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={onRetryDays} />
    </> : null}
    {months.problem ? <>
      <AppText accessibilityRole="alert">{months.problem}</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={months.retry} />
    </> : null}
    {!reports && !months.problem ? <AppText>Đang tải…</AppText> : null}
    {months.creating ? <AppText accessibilityLiveRegion="polite">Đang chuẩn bị…</AppText> : null}
    {reports?.length ? <View style={styles.periods} accessibilityRole="radiogroup" accessibilityLabel="Tháng nhìn lại">
      {reports.map((report) => <Chip key={report.id} label={formatMonth(report.from)} selected={selected === report.id}
        onPress={() => onSelect(report.id)} />)}</View> : null}
    {months.moreError ? <AppText accessibilityRole="alert">Chưa tải được các tháng cũ hơn.</AppText> : null}
    {months.hasMore ? <AppButton title="Xem thêm tháng cũ" variant="secondary" disabled={months.loadingMore}
      onPress={() => void months.loadMore()} /> : null}
    {selected ? <ReportPreview key={selected} id={selected} /> : reports && !months.creating ? <AppText>
      {journalDays !== null && journalDays < MIN_JOURNAL_DAYS ? 'Viết nhật ký ít nhất 3 ngày để có bản nhìn lại đầu tiên.' : 'Chưa có bản nhìn lại nào.'}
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
