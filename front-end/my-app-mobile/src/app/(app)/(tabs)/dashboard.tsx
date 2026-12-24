import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, PaperCard, Screen, ScreenHeader, SegmentedControl, Skeleton, StatusView, TAB_EDGES } from '@/components/ui';
import { emotionInfo, moodInfo, TOPICS } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { MascotPanel } from '@/features/mascot/mascot-panel';
import { CheckinCard } from '@/features/checkin/checkin-card';
import { getDashboard, type Dashboard } from '@/features/overview/api';
import { MetricCard } from '@/features/overview/metric-card';
import { average, denseDays, metricTrend, type MetricKey } from '@/features/overview/metric-trend';
import { MoodStressChart, type TrendView } from '@/features/overview/mood-stress-chart';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { formatShortDay } from '@/lib/date';
import { ReportsSection } from '@/features/insights/reports-section';

type Range = '7d' | '30d' | '90d';
const RANGES: { value: Range; label: string }[] = [
  { value: '7d', label: '7 ngày' }, { value: '30d', label: '30 ngày' }, { value: '90d', label: '90 ngày' }];

function Stat({ value, label }: { value: number; label: string }) {
  return <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
    <AppText style={styles.statValue}>{value}</AppText>
    <AppText variant="caption" style={styles.statLabel}>{label}</AppText>
  </View>;
}

/** Thanh ngang có nhãn chữ và số; màu chỉ để phân biệt thêm. */
function Bars({ items, unit = '' }: { items: { key: string; label: string; color: string; count: number }[]; unit?: string }) {
  const max = unit === '%' ? 100 : Math.max(...items.map((item) => item.count), 1);
  return <View style={styles.bars}>{items.map((item) =>
    <View key={item.key} style={styles.barRow} accessible accessibilityLabel={`${item.label}: ${item.count}${unit}`}>
      <AppText style={styles.barLabel} numberOfLines={1}>{item.label}</AppText>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${Math.max((item.count / max) * 100, 4)}%`, backgroundColor: item.color }]} />
      </View>
      <AppText style={[styles.barCount, unit ? styles.barPercent : null]}>{item.count}{unit}</AppText>
    </View>)}
  </View>;
}

/** Cột số trang theo ngày; với 90 ngày gộp theo tuần để cột không quá mảnh. */
function Timeline({ data }: { data: Dashboard }) {
  const days = denseDays(data);
  if (!days.length) return null;
  const size = days.length > 45 ? 7 : 1;
  const buckets: { from: string; to: string; count: number }[] = [];
  for (let i = 0; i < days.length; i += size) {
    const chunk = days.slice(i, i + size);
    buckets.push({ from: chunk[0].date, to: chunk[chunk.length - 1].date, count: chunk.reduce((sum, day) => sum + day.journalCount, 0) });
  }
  const max = Math.max(...buckets.map((bucket) => bucket.count), 1);
  const active = buckets.filter((bucket) => bucket.count > 0).length;
  return <View accessible accessibilityLabel={`Biểu đồ số trang theo ${size === 7 ? 'tuần' : 'ngày'}: ${active} trên ${buckets.length} ${size === 7 ? 'tuần' : 'ngày'} có viết.`}>
    <View style={styles.columns}>{buckets.map((bucket) =>
      <View key={bucket.from} style={styles.column}>
        <View style={[styles.columnFill, bucket.count ? { height: `${(bucket.count / max) * 100}%` } : styles.columnEmpty]} />
      </View>)}
    </View>
    <View style={styles.axis}>
      <AppText variant="caption">{formatShortDay(days[0].date)}</AppText>
      <AppText variant="caption">{size === 7 ? 'mỗi cột = 1 tuần' : 'mỗi cột = 1 ngày'}</AppText>
      <AppText variant="caption">{formatShortDay(days[days.length - 1].date)}</AppText>
    </View>
  </View>;
}

export default function DashboardScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const params = useLocalSearchParams<{ view?: string; report?: string; range?: string }>();
  const view = params.view === 'weekly' ? 'weekly' : params.view === 'monthly' ? 'monthly' : 'recent';
  const selectReport = useCallback((id: string) => router.setParams({ report: id }), []);
  const [data, setData] = useState<Dashboard | null>(null);
  /** 90 ngày, để so 30 ngày gần nhất với 30 ngày trước đó (như web). */
  const [history, setHistory] = useState<Dashboard | null>(null);
  const range: Range = params.range === '7d' ? '7d' : params.range === '90d' ? '90d' : '30d';
  const [trendView, setTrendView] = useState<TrendView>('mood');
  const [supportOpen, setSupportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { setError(null);
    try {
      const [value, longer] = await Promise.all([getDashboard(range), range === '90d' ? null : getDashboard('90d')]);
      setData(value); setHistory(longer ?? value);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải tổng quan.'); }
  }, [range]);
  useFocusEffect(useCallback(() => { if (userId) void load(); }, [userId, load]));
  const changeRange = (value: Range) => { setData(null); router.setParams({ range: value }); };

  const moods = (data?.topMoods ?? []).filter((item) => item.count > 0)
    .map((item) => { const info = moodInfo(item.code)!; return { key: item.code, label: info.label, color: info.color, count: item.count }; });
  // Như web: tỉ lệ % bài đã phân tích có sắc thái chính này (API chỉ đếm sắc thái chính, cộng lại bằng số bài).
  const toneTotal = data?.topEmotions.reduce((sum, item) => sum + item.count, 0) ?? 0;
  const tones = toneTotal ? data!.topEmotions.filter((item) => item.count > 0).map((item) => { const info = emotionInfo(item.code);
    return { key: item.code, label: info.label, color: info.color, count: Math.round((item.count / toneTotal) * 100) }; }) : [];
  const trend = (key: MetricKey) => history && range !== '90d' ? metricTrend(history.timeline, history.to, key, Number.parseInt(range, 10))
    : data ? { current: average(data.timeline, key).value, previous: null, direction: null, good: null }
    : { current: null, previous: null, direction: null, good: null };
  const score = (value: number) => (Math.round(value * 10) / 10).toString().replace('.', ',');

  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <ScreenHeader eyebrow="TỔNG QUAN" title="Những ngày đã qua." />
    <CheckinCard timezone={session.profile?.timezone || 'Asia/Ho_Chi_Minh'} onSaved={() => void load()} />
    <MascotPanel mascot={session.profile?.mascot} variant="overview" streak={data?.currentJournalStreak} />
    <AppButton title="Viết nhật ký" variant="secondary" onPress={() => router.push('/journal-editor')} />
    <SegmentedControl accessibilityLabel="Góc nhìn tổng quan" value={view}
      options={[{ value: 'recent', label: 'Gần đây' }, { value: 'weekly', label: 'Nhìn lại tuần' }, { value: 'monthly', label: 'Nhìn lại tháng' }]}
      onChange={(value) => router.setParams({ view: value, report: '' })} />
    {view === 'recent' ? <>
    <SegmentedControl options={RANGES} value={range} onChange={changeRange} accessibilityLabel="Khoảng thời gian" />
    {data ? <AppText variant="caption">{formatShortDay(data.from)} – {formatShortDay(data.to)} · {data.timezone}</AppText> : null}
    {error ? <StatusView icon="cloud-offline-outline" title="Không thể tải tổng quan" message={error} onRetry={() => void load()} /> : null}
    {!error && !data ? <View style={styles.stack}>
      <View style={styles.stats}>{[0, 1, 2].map((key) => <View key={key} style={styles.stat}><Skeleton height={28} width="60%" /><Skeleton height={12} /></View>)}</View>
      <Skeleton height={120} />
    </View> : null}
    {data ? <>
      <View style={styles.stats}>
        <Stat value={data.journalEntryCount} label="trang nhật ký" />
        <Stat value={data.currentJournalStreak} label="ngày liên tục" />
        <Stat value={data.longestJournalStreak} label="chuỗi dài nhất" />
      </View>
      <View style={styles.section}>
        <AppText variant="heading" accessibilityRole="header">Trung bình {Number.parseInt(range, 10)} ngày gần nhất</AppText>
        <View style={styles.metrics}>
          <MetricCard label="Tâm trạng" icon="happy-outline" trend={trend('moodScore')} format={(v) => `${score(v)}/10`} />
          <MetricCard label="Stress" icon="pulse-outline" trend={trend('stressScore')} format={(v) => `${score(v)}/10`} />
          <MetricCard label="Năng lượng" icon="flash-outline" trend={trend('energyScore')} format={(v) => `${score(v)}/10`} />
          <MetricCard label="Giấc ngủ" icon="moon-outline" trend={trend('sleepMinutes')} format={(v) => `${score(v / 60)} giờ`} />
        </View>
      </View>
      <PaperCard style={styles.card}>
        <AppText variant="heading" accessibilityRole="header">Xu hướng</AppText>
        <SegmentedControl accessibilityLabel="Chuỗi hiển thị" value={trendView} onChange={setTrendView}
          options={[{ value: 'mood', label: 'Tâm trạng' }, { value: 'stress', label: 'Stress' }, { value: 'both', label: 'Cả hai' }]} />
        <MoodStressChart days={denseDays(data)} view={trendView} />
      </PaperCard>
      {data.timeline.length ? <PaperCard style={styles.card}>
        <AppText variant="heading">Nhịp viết</AppText>
        <Timeline data={data} />
      </PaperCard> : null}
      <PaperCard style={styles.card}>
        <AppText variant="heading">Tâm trạng bạn chọn</AppText>
        <AppText variant="caption">Cảm xúc bạn chọn khi viết mỗi bài (số bài).</AppText>
        {moods.length ? <Bars items={moods} />
          : <AppText variant="caption">Chọn tâm trạng khi viết, thông tin sẽ xuất hiện ở đây.</AppText>}
      </PaperCard>
      <PaperCard style={styles.card}>
        <AppText variant="heading">Sắc thái trong lời viết</AppText>
        <AppText variant="caption">Sắc thái chính MyLog nhận ra trong lời viết của mỗi bài (% số bài đã phân tích), có thể khác cảm xúc bạn chọn.</AppText>
        {tones.length ? <Bars items={tones} unit="%" /> : <AppText variant="caption">Chưa có bài nào được phân tích sắc thái.</AppText>}
      </PaperCard>
      <PaperCard style={styles.card}>
        <AppText variant="heading">Chủ đề nổi bật</AppText>
        {data.topTopics.length ? <View style={styles.chips}>{data.topTopics.map((item) =>
          <Chip key={item.code} label={`${TOPICS[item.code] ?? item.code} · ${item.count}`}
            accessibilityLabel={`${TOPICS[item.code] ?? item.code}: ${item.count} bài`} />)}</View>
          : <AppText variant="caption">Chưa có chủ đề để hiển thị.</AppText>}
      </PaperCard>
    </> : null}
    </> : userId ? <ReportsSection key={`${userId}|${view}`} type={view === 'monthly' ? 'MONTHLY' : 'WEEKLY'}
      timezone={session.profile?.timezone || 'Asia/Ho_Chi_Minh'} reportId={params.report || undefined} onSelect={selectReport} /> : null}
    <AppButton title="Khám phá Góc thấu hiểu" variant="secondary" onPress={() => router.push('/insights')} />
    <View style={styles.support}>
      <Ionicons name="heart-outline" size={22} color={Palette.danger} />
      <View style={styles.flex}>
        <AppText style={styles.bold}>Cần sự trợ giúp khẩn cấp?</AppText>
        <AppText variant="caption">Xem các nguồn hỗ trợ đã được xác minh</AppText>
      </View>
      <AppButton title="Mở hỗ trợ" variant="secondary" style={styles.small} onPress={() => setSupportOpen(true)} />
    </View>
    <AppText variant="caption">Các chỉ số mô tả dữ liệu đã ghi nhận; không dùng để chẩn đoán.</AppText>
    <SafetySupportModal visible={supportOpen} onClose={() => setSupportOpen(false)} />
  </View></Screen>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three, paddingBottom: Spacing.four },
  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, gap: 2, padding: Spacing.three - 4, borderRadius: Radius.control, borderWidth: 2, borderColor: Palette.ink,
    backgroundColor: Palette.surface },
  statValue: { fontSize: 30, lineHeight: 34, fontWeight: '900' },
  statLabel: { color: Palette.ink },
  card: { gap: Spacing.three, marginRight: 4 },
  bars: { gap: Spacing.two },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  barLabel: { width: 96, fontSize: 14 },
  barTrack: { flex: 1, height: 14, borderRadius: 7, backgroundColor: Palette.surface, borderWidth: 1.5, borderColor: Palette.ink, overflow: 'hidden' },
  barFill: { height: '100%', borderRightWidth: 1.5, borderColor: Palette.ink },
  barCount: { width: 28, textAlign: 'right', fontWeight: '700', fontSize: 14 },
  barPercent: { width: 44 },
  section: { gap: Spacing.two },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  support: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card,
    borderWidth: 2, borderColor: '#F0A8A8', backgroundColor: '#FCEDEC' },
  flex: { flex: 1 },
  bold: { fontWeight: '800' },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  columns: { flexDirection: 'row', alignItems: 'flex-end', height: 96, gap: 2 },
  column: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  columnFill: { backgroundColor: Palette.ink, borderTopLeftRadius: 3, borderTopRightRadius: 3, minHeight: 4 },
  columnEmpty: { height: 3, backgroundColor: Palette.muted, minHeight: 3 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.one },
});
