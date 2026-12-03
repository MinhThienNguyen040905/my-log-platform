import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, Screen, ScreenHeader, StatusView, TAB_EDGES } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { MascotPanel } from '@/features/mascot/mascot-panel';
import { listInsights, listReports, type Insight, type Report } from '@/features/overview/api';
import { SelfCareSection } from '@/features/selfcare/self-care-section';
import { formatShortDay } from '@/lib/date';

const REPORT_TYPES: Record<string, string> = { WEEKLY: 'Nhìn lại tuần', MONTHLY: 'Nhìn lại tháng' };
const STATUS: Record<string, string> = { READY: 'Sẵn sàng', PENDING: 'Đang chuẩn bị', PROCESSING: 'Đang chuẩn bị', FAILED: 'Chưa tạo được' };
const range = (from: string, to: string) => `${formatShortDay(from)} – ${formatShortDay(to)}`;

export default function InsightsScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const [insights, setInsights] = useState<Insight[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [insightCursor, setInsightCursor] = useState<string | null>(null);
  const [reportCursor, setReportCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllReports, setShowAllReports] = useState(false);
  const load = useCallback(async (kind?: 'insights' | 'reports', cursor?: string) => { setLoading(true); setError(null);
    try {
      if (!kind || kind === 'insights') { const page = await listInsights(kind ? cursor : undefined);
        setInsights((current) => kind ? [...current, ...page.items.filter((item) => !current.some((old) => old.id === item.id))] : page.items);
        setInsightCursor(page.nextCursor); }
      if (!kind || kind === 'reports') { const page = await listReports(kind ? cursor : undefined);
        setReports((current) => kind ? [...current, ...page.items.filter((item) => !current.some((old) => old.id === item.id))] : page.items);
        setReportCursor(page.nextCursor); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải phân tích.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { if (userId) void load(); }, [userId, load]));

  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <ScreenHeader eyebrow="GÓC THẤU HIỂU" title="Điều dữ liệu kể lại."
      subtitle="Báo cáo và góc nhìn do máy chủ tính từ nhật ký của bạn; không dùng để chẩn đoán." />
    <MascotPanel mascot={session.profile?.mascot} variant="insight" />
    {error ? <StatusView icon="cloud-offline-outline" title="Không thể tải phân tích" message={error} onRetry={() => void load()} /> : null}

    <AppText variant="title" accessibilityRole="header">Báo cáo</AppText>
    {loading && !reports.length ? <AppText variant="caption">Đang tải…</AppText> : null}
    {!loading && !error && !reports.length ? <AppText variant="caption">Chưa có báo cáo. Báo cáo xuất hiện khi bạn viết đủ ngày trong tuần.</AppText> : null}
    {(showAllReports ? reports : reports.slice(0, 3)).map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Mở báo cáo ${REPORT_TYPES[item.type] ?? item.type} ${range(item.from, item.to)}`}
      onPress={() => router.push({ pathname: '/report/[id]', params: { id: item.id } })}
      style={({ pressed }) => [styles.report, pressed && styles.pressed]}>
      <View style={styles.reportIcon}><Ionicons name="document-text-outline" size={22} color={Palette.ink} /></View>
      <View style={styles.flex}>
        <AppText variant="heading">{REPORT_TYPES[item.type] ?? item.type}</AppText>
        <AppText variant="caption">{range(item.from, item.to)} · {STATUS[item.status] ?? item.status}</AppText>
      </View>
      <Ionicons name="chevron-forward" size={20} color={Palette.ink} />
    </Pressable>)}
    {!showAllReports && reports.length > 3
      ? <AppButton title={`Xem tất cả báo cáo (${reports.length}${reportCursor ? '+' : ''})`} variant="secondary" onPress={() => setShowAllReports(true)} />
      : reportCursor ? <AppButton title="Xem thêm báo cáo" variant="secondary" onPress={() => void load('reports', reportCursor)} /> : null}

    <AppText variant="title" accessibilityRole="header">Góc nhìn</AppText>
    {!loading && !error && !insights.length ? <AppText variant="caption">Góc nhìn xuất hiện khi dữ liệu đủ để nhận ra một xu hướng.</AppText> : null}
    {insights.map((item) => <PaperCard key={item.id} style={styles.card}>
      <AppText variant="eyebrow" style={styles.muted}>{range(item.from, item.to)} · {item.sampleSize} ngày dữ liệu</AppText>
      <AppText>{item.narrative || `Xu hướng: ${item.direction}`}</AppText>
    </PaperCard>)}
    {insightCursor ? <AppButton title="Xem thêm góc nhìn" variant="secondary" onPress={() => void load('insights', insightCursor)} /> : null}

    <SelfCareSection timezone={session.profile?.timezone || 'Asia/Ho_Chi_Minh'} />
  </View></Screen>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three, paddingBottom: Spacing.five },
  flex: { flex: 1 },
  muted: { color: Palette.secondary },
  card: { gap: Spacing.two, marginRight: 4 },
  report: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.card,
    borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  pressed: { backgroundColor: Palette.paper },
  reportIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Palette.paper, borderWidth: 2, borderColor: Palette.ink,
    alignItems: 'center', justifyContent: 'center' },
});
