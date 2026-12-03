import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Screen, ScreenHeader, StatusView } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api/client';
import { formatShortDay } from '@/lib/date';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { ReportContent } from '@/features/insights/report-content';
import { shareReportCsv, shareReportPdf } from '@/features/insights/report-export';
import {
  getRegenerationAllowance, getReport, regenerateReport, type RegenerationAllowance, type Report,
} from '@/features/overview/api';

const TITLE: Record<string, string> = { WEEKLY: 'Nhìn lại tuần', MONTHLY: 'Nhìn lại tháng' };
const preparing = (report: Report | null) => !!report && ['PENDING', 'PROCESSING'].includes(report.status);

/** Chi tiết bản nhìn lại (spec UC-15): tự tải lại khi đang chuẩn bị, tạo lại với dữ liệu mới tối đa một lần mỗi tuần. */
export default function ReportDetailScreen() {
  useProtectedProfile();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<Report | null>(null);
  const [allowance, setAllowance] = useState<RegenerationAllowance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [value, allow] = await Promise.all([getReport(id), getRegenerationAllowance().catch(() => null)]);
      setReport(value); setAllowance(allow); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải bản nhìn lại.'); }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  // Worker đang chuẩn bị: hỏi lại mỗi 5 giây cho tới khi xong.
  const waiting = preparing(report);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { void load(); }, 5000);
    return () => clearInterval(timer);
  }, [waiting, load]);

  const regenerate = async () => {
    if (!report) return;
    setRegenerating(true); setRegenerateError(null);
    try {
      const created = await regenerateReport(report.id);
      router.replace({ pathname: '/report/[id]', params: { id: created.id } });
    } catch (cause) {
      setRegenerateError(cause instanceof ApiError && cause.status === 409
        ? 'Tuần này bạn đã dùng lượt tạo lại.' : 'Chưa tạo lại được, bạn thử lại sau ít phút nhé.');
      setAllowance(await getRegenerationAllowance().catch(() => null));
    } finally { setRegenerating(false); }
  };

  const exportAs = async (format: 'csv' | 'pdf') => {
    if (!report) return;
    setExporting(format); setExportError(null);
    try { await (format === 'csv' ? shareReportCsv(report) : shareReportPdf(report)); }
    catch (cause) { setExportError(cause instanceof Error && cause.message ? cause.message : 'Chưa xuất được, bạn thử lại nhé.'); }
    finally { setExporting(null); }
  };

  const used = allowance?.available === false;
  return <Screen><View style={styles.stack}>
    <ScreenHeader back fallback="/insights" eyebrow="BẢN NHÌN LẠI" title={report ? TITLE[report.type] ?? report.type : 'Bản nhìn lại'}
      subtitle={report ? `${formatShortDay(report.from)} – ${formatShortDay(report.to)}${report.version > 1 ? ` · phiên bản ${report.version}` : ''}` : undefined} />
    {!report ? <StatusView title={error ? 'Không thể tải bản nhìn lại' : 'Đang tải bản nhìn lại'} message={error ?? undefined}
      onRetry={error ? () => void load() : undefined} /> : null}
    {waiting ? <StatusView title="Đang chuẩn bị" message="Bản nhìn lại đang được xử lý. Trang sẽ tự cập nhật." /> : null}
    {report?.status === 'FAILED' ? <StatusView icon="alert-circle-outline" title="Bản nhìn lại chưa được tạo thành công." /> : null}
    {report?.status === 'READY' ? <>
      <AppButton title={regenerating ? 'Đang tạo lại…' : 'Tạo lại với dữ liệu mới'} variant="secondary"
        disabled={regenerating || !allowance || used} onPress={() => void regenerate()} />
      {used ? <AppText variant="caption">Tuần này bạn đã dùng lượt tạo lại. Bạn có thể tạo lại từ {formatShortDay(allowance.availableFrom)}.</AppText> : null}
      {regenerateError && !used ? <AppText accessibilityRole="alert">{regenerateError}</AppText> : null}
      <ReportContent report={report} />
      <View style={styles.exports}>
        <AppButton title={exporting === 'csv' ? 'Đang tạo…' : 'Tải CSV'} variant="secondary" style={styles.flex}
          disabled={!!exporting} onPress={() => void exportAs('csv')} />
        <AppButton title={exporting === 'pdf' ? 'Đang tạo…' : 'Lưu PDF'} variant="secondary" style={styles.flex}
          disabled={!!exporting} onPress={() => void exportAs('pdf')} />
      </View>
      <AppText variant="caption">Tệp được tạo trên máy và mở bảng chia sẻ để bạn chọn nơi lưu.</AppText>
      {exportError ? <AppText accessibilityRole="alert">{exportError}</AppText> : null}
    </> : null}
  </View></Screen>;
}
const styles = StyleSheet.create({ stack: { gap: Spacing.three, paddingBottom: Spacing.four },
  exports: { flexDirection: 'row', gap: Spacing.two }, flex: { flex: 1 } });
