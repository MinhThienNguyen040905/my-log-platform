import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Screen, ScreenHeader, StatusView } from '@/components/ui';
import { Palette, Radius, Shelf, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api/client';
import { formatShortDay } from '@/lib/date';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { neighbours } from '@/features/insights/bookshelf';
import { ReportContent } from '@/features/insights/report-content';
import { newestFirst } from '@/features/insights/report-summary';
import { shareReportCsv, shareReportPdf } from '@/features/insights/report-export';
import {
  getRegenerationAllowance, getReport, getReportAvailability, listReports, regenerateReport, type RegenerationAllowance, type Report,
} from '@/features/overview/api';

const TITLE: Record<string, string> = { WEEKLY: 'Nhìn lại tuần', MONTHLY: 'Nhìn lại tháng' };
const preparing = (report: Report | null) => !!report && ['PENDING', 'PROCESSING'].includes(report.status);

/** Chi tiết bản nhìn lại (spec UC-15): tự tải lại khi đang chuẩn bị, tạo lại với dữ liệu mới tối đa một lần mỗi tuần. */
export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ReportDetail key={id} id={id} />;
}

function ReportDetail({ id }: { id: string }) {
  useProtectedProfile();
  const [report, setReport] = useState<Report | null>(null);
  const [allowance, setAllowance] = useState<RegenerationAllowance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [longWait, setLongWait] = useState(false);
  const [near, setNear] = useState<{ older?: string; newer?: string }>({});
  const focused = useRef(false);
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (!id || loading.current) return;
    loading.current = true;
    try {
      const [value, allow, availability] = await Promise.all([getReport(id), getRegenerationAllowance().catch(() => null), getReportAvailability().catch(() => null)]);
      if (!focused.current) return;
      setReport(value); setAllowance(allow); setEnabled(availability?.enabled ?? null);
      setError(availability ? null : 'Chưa kiểm tra được khả năng tạo bản nhìn lại.');
    } catch (cause) { if (focused.current) setError(cause instanceof Error ? cause.message : 'Không thể tải bản nhìn lại.'); }
    finally { loading.current = false; }
  }, [id]);
  useFocusEffect(useCallback(() => { focused.current = true; void load(); return () => { focused.current = false; }; }, [load]));
  // Kỳ liền trước và liền sau để lật tiếp; không tải được thì chỉ ẩn hai nút.
  const type = report?.type;
  useEffect(() => {
    if (type !== 'WEEKLY' && type !== 'MONTHLY') return;
    let active = true;
    void listReports(undefined, type).then((page) => { if (active) setNear(neighbours(newestFirst(page.items), id)); }).catch(() => {});
    return () => { active = false; };
  }, [type, id]);
  // Worker đang chuẩn bị: hỏi lại mỗi 5 giây cho tới khi xong.
  const waiting = preparing(report);
  useFocusEffect(useCallback(() => {
    if (!waiting || enabled !== true || longWait || error) return;
    const timer = setInterval(() => { if (AppState.currentState === 'active') void load(); }, 5000);
    const timeout = setTimeout(() => setLongWait(true), 120_000);
    return () => { clearInterval(timer); clearTimeout(timeout); };
  }, [waiting, load, enabled, longWait, error]));

  const regenerate = async () => {
    if (!report) return;
    setRegenerating(true); setRegenerateError(null);
    try {
      const created = await regenerateReport(report.id);
      router.replace({ pathname: '/report/[id]', params: { id: created.id } });
    } catch (cause) {
      setRegenerateError(cause instanceof ApiError && cause.status === 409
        ? 'Tuần này bạn đã dùng lượt tạo lại.' : cause instanceof ApiError && cause.status === 503
          ? 'Tạm thời chưa thể tạo bản nhìn lại.' : 'Chưa tạo lại được, bạn thử lại sau ít phút nhé.');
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

  const open = (target?: string) => { if (target) router.replace({ pathname: '/report/[id]', params: { id: target } }); };

  const used = allowance?.available === false;
  return <Screen><View style={styles.stack}>
    <ScreenHeader back fallback="/dashboard" eyebrow="BẢN NHÌN LẠI" title={report ? TITLE[report.type] ?? report.type : 'Bản nhìn lại'}
      subtitle={report ? `${formatShortDay(report.from)} – ${formatShortDay(report.to)}${report.version > 1 ? ` · phiên bản ${report.version}` : ''}` : undefined} />
    {!report ? <StatusView title={error ? 'Không thể tải bản nhìn lại' : 'Đang tải bản nhìn lại'} message={error ?? undefined}
      onRetry={error ? () => void load() : undefined} /> : null}
    {near.older || near.newer ? <View style={styles.exports}>
      <AppButton title="← Cũ hơn" variant="secondary" style={styles.flex} disabled={!near.older} accessibilityLabel="Kỳ trước đó"
        onPress={() => open(near.older)} />
      <AppButton title="Mới hơn →" variant="secondary" style={styles.flex} disabled={!near.newer} accessibilityLabel="Kỳ mới hơn"
        onPress={() => open(near.newer)} />
    </View> : null}
    {enabled === false ? <AppText>Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.</AppText> : null}
    {report && error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
    {waiting && enabled === true && !longWait && !error ? <StatusView title="Đang chuẩn bị" message="Bản nhìn lại đang được xử lý. Trang sẽ tự cập nhật." /> : null}
    {longWait ? <AppText>Bản nhìn lại đang mất nhiều thời gian hơn dự kiến.</AppText> : null}
    {longWait || error ? <AppButton title="Kiểm tra lại" variant="secondary" onPress={() => { setLongWait(false); void load(); }} /> : null}
    {report && ['FAILED', 'DEAD'].includes(report.status) ? <StatusView icon="alert-circle-outline" title="Bản nhìn lại chưa được tạo thành công." /> : null}
    {report?.status === 'READY' ? <>
      <View style={styles.page}><ReportContent report={report} /></View>
      <View style={styles.exports}>
        <AppButton title={exporting === 'csv' ? 'Đang tạo…' : 'Tải CSV'} variant="secondary" style={styles.flex}
          disabled={!!exporting} onPress={() => void exportAs('csv')} />
        <AppButton title={exporting === 'pdf' ? 'Đang tạo…' : 'Lưu PDF'} variant="secondary" style={styles.flex}
          disabled={!!exporting} onPress={() => void exportAs('pdf')} />
      </View>
      <AppText variant="caption">Tệp được tạo trên máy và mở bảng chia sẻ để bạn chọn nơi lưu.</AppText>
      {exportError ? <AppText accessibilityRole="alert">{exportError}</AppText> : null}
      <AppButton title={regenerating ? 'Đang tạo lại…' : 'Tạo lại với dữ liệu mới'} variant="secondary"
        disabled={regenerating || !allowance || used || enabled !== true} onPress={() => void regenerate()} />
      {used ? <AppText variant="caption">Tuần này bạn đã dùng lượt tạo lại. Bạn có thể tạo lại từ {formatShortDay(allowance.availableFrom)}.</AppText> : null}
      {regenerateError && !used ? <AppText accessibilityRole="alert">{regenerateError}</AppText> : null}
    </> : null}
  </View></Screen>;
}
const styles = StyleSheet.create({ stack: { gap: Spacing.three, paddingBottom: Spacing.four },
  exports: { flexDirection: 'row', gap: Spacing.two }, flex: { flex: 1 },
  // Trang sách: gáy bên trái, giấy kem.
  page: { padding: Spacing.three, borderWidth: 2, borderLeftWidth: 8, borderColor: Palette.ink, borderRadius: Radius.card,
    borderTopLeftRadius: 6, borderBottomLeftRadius: 6, backgroundColor: Shelf.page } });
