import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, SegmentedControl } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import { createReport, getDashboard, listReports, type Report, type ReportType } from '@/features/overview/api';
import { lastFinishedPeriodStart, latestPerPeriod } from './report-summary';

/** Giống web (`INSIGHT_MIN_JOURNAL_DAYS`): cần ít nhất 3 ngày có nhật ký trong 90 ngày mới tự tạo bản nhìn lại. */
const MIN_JOURNAL_DAYS = 3;
/** "Các kỳ trước": 4 tuần hoặc 1 tháng trước bản mới nhất, như web. */
const OLDER: Record<ReportType, number> = { WEEKLY: 4, MONTHLY: 1 };
const TITLE: Record<string, string> = { WEEKLY: 'Nhìn lại tuần', MONTHLY: 'Nhìn lại tháng' };
const STATUS: Record<string, string> = { READY: 'Sẵn sàng', PENDING: 'Đang chuẩn bị', PROCESSING: 'Đang chuẩn bị', FAILED: 'Chưa tạo được' };
const preparing = (report: Report | undefined) => !!report && ['PENDING', 'PROCESSING'].includes(report.status);

/**
 * Bản nhìn lại tuần/tháng (spec UC-15). Bản của kỳ vừa kết thúc tự xuất hiện: chưa có thì xin máy chủ tạo một lần mỗi
 * lần mở tab (máy chủ trả bản cũ nếu đã có). Trong lúc worker chuẩn bị, tab tự tải lại mỗi 4 giây.
 */
export function ReportsSection() {
  const [type, setType] = useState<ReportType>('WEEKLY');
  const [reports, setReports] = useState<Report[] | null>(null);
  const [journalDays, setJournalDays] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const requested = useRef(new Set<string>());
  const pending = useRef(false);

  const load = useCallback(async (kind: ReportType) => {
    setError(null);
    try {
      const [page, history] = await Promise.all([listReports(undefined, kind), getDashboard('90d')]);
      const latest = latestPerPeriod(page.items);
      const days = history.timeline.filter((day) => day.journalCount > 0).length;
      setReports(latest); setJournalDays(days);
      pending.current = preparing(latest[0]);
      const expected = lastFinishedPeriodStart(kind);
      const key = `${kind}|${expected}`;
      if (days >= MIN_JOURNAL_DAYS && !latest.some((report) => report.from === expected) && !requested.current.has(key)) {
        requested.current.add(key);
        setCreating(true);
        // Lỗi (ví dụ 429) thì bỏ đánh dấu để nút "Thử lại" xin tạo lại được.
        try { await createReport(kind); } catch (cause) { requested.current.delete(key); throw cause; } finally { setCreating(false); }
        const again = latestPerPeriod((await listReports(undefined, kind)).items);
        setReports(again); pending.current = preparing(again[0]);
      }
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : 'Không thể tải bản nhìn lại.'); }
  }, []);

  useFocusEffect(useCallback(() => {
    void load(type);
    const timer = setInterval(() => { if (pending.current) void load(type); }, 4000);
    return () => clearInterval(timer);
  }, [load, type]));

  const latest = reports?.[0];
  const older = reports?.slice(1, 1 + OLDER[type]) ?? [];
  return <View style={styles.section}>
    <AppText variant="title" accessibilityRole="header">Bản nhìn lại</AppText>
    <SegmentedControl accessibilityLabel="Loại bản nhìn lại" value={type}
      onChange={(value) => { setReports(null); setType(value); }}
      options={[{ value: 'WEEKLY', label: 'Tuần' }, { value: 'MONTHLY', label: 'Tháng' }]} />
    {error ? <View style={styles.section}>
      <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={() => void load(type)} />
    </View> : null}
    {!reports && !error ? <AppText variant="caption">Đang tải…</AppText> : null}
    {creating || preparing(latest) ? <AppText variant="caption" accessibilityLiveRegion="polite">
      MyLog đang chuẩn bị bản nhìn lại {type === 'MONTHLY' ? 'tháng' : 'tuần'} vừa qua…</AppText> : null}
    {reports && !reports.length && !creating ? <AppText variant="caption">
      {journalDays !== null && journalDays < MIN_JOURNAL_DAYS
        ? `Viết nhật ký ít nhất ${MIN_JOURNAL_DAYS} ngày để MyLog tạo bản nhìn lại đầu tiên.`
        : 'Chưa có bản nhìn lại nào.'}</AppText> : null}
    {latest ? <ReportRow report={latest} highlight /> : null}
    {older.length ? <AppText variant="eyebrow" style={styles.muted}>Các kỳ trước</AppText> : null}
    {older.map((report) => <ReportRow key={report.id} report={report} />)}
  </View>;
}

function ReportRow({ report, highlight = false }: { report: Report; highlight?: boolean }) {
  const range = `${formatShortDay(report.from)} – ${formatShortDay(report.to)}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Mở ${TITLE[report.type] ?? report.type} ${range}`}
    onPress={() => router.push({ pathname: '/report/[id]', params: { id: report.id } })}
    style={({ pressed }) => [styles.row, highlight && styles.highlight, pressed && styles.pressed]}>
    <View style={styles.icon}><Ionicons name="document-text-outline" size={22} color={Palette.ink} /></View>
    <View style={styles.flex}>
      <AppText variant="heading">{TITLE[report.type] ?? report.type}</AppText>
      <AppText variant="caption">{range} · {STATUS[report.status] ?? report.status}</AppText>
    </View>
    <Ionicons name="chevron-forward" size={20} color={Palette.ink} />
  </Pressable>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  flex: { flex: 1 },
  muted: { color: Palette.secondary },
  error: { color: Palette.danger },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.card,
    borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  highlight: { backgroundColor: Palette.paper },
  pressed: { backgroundColor: Palette.muted },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Palette.surface, borderWidth: 2, borderColor: Palette.ink,
    alignItems: 'center', justifyContent: 'center' },
});
