import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, PaperCard, Screen, ScreenHeader, SegmentedControl, Skeleton, StatusView, TAB_EDGES } from '@/components/ui';
import { emotionInfo, moodInfo } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { getDashboard, type Dashboard } from '@/features/overview/api';
import { formatShortDay, parseLocalDate, toLocalDate } from '@/lib/date';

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
function Bars({ items }: { items: { key: string; label: string; color: string; count: number }[] }) {
  const max = Math.max(...items.map((item) => item.count), 1);
  return <View style={styles.bars}>{items.map((item) =>
    <View key={item.key} style={styles.barRow} accessible accessibilityLabel={`${item.label}: ${item.count}`}>
      <AppText style={styles.barLabel} numberOfLines={1}>{item.label}</AppText>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${Math.max((item.count / max) * 100, 4)}%`, backgroundColor: item.color }]} />
      </View>
      <AppText style={styles.barCount}>{item.count}</AppText>
    </View>)}
  </View>;
}

/** Backend chỉ trả ngày có dữ liệu; dựng đủ từng ngày trong khoảng để trục thời gian đúng. */
function denseDays(data: Dashboard): { date: string; journalCount: number }[] {
  const counts = new Map(data.timeline.map((day) => [day.date, day.journalCount]));
  const days: { date: string; journalCount: number }[] = [];
  for (let date = parseLocalDate(data.from), end = parseLocalDate(data.to); date <= end; date.setDate(date.getDate() + 1)) {
    const key = toLocalDate(date);
    days.push({ date: key, journalCount: counts.get(key) ?? 0 });
  }
  return days;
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

function LinkRow({ icon, title, caption, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; caption: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={caption} onPress={onPress}
    style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}>
    <View style={styles.linkIcon}><Ionicons name={icon} size={22} color={Palette.ink} /></View>
    <View style={styles.linkText}><AppText variant="heading">{title}</AppText><AppText variant="caption">{caption}</AppText></View>
    <Ionicons name="chevron-forward" size={20} color={Palette.ink} />
  </Pressable>;
}

export default function DashboardScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const [data, setData] = useState<Dashboard | null>(null);
  const [range, setRange] = useState<Range>('30d');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { setError(null);
    try { setData(await getDashboard(range)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải tổng quan.'); }
  }, [range]);
  useFocusEffect(useCallback(() => { if (userId) void load(); }, [userId, load]));
  const changeRange = (value: Range) => { setData(null); setRange(value); };

  const moods = (data?.topMoods ?? []).filter((item) => item.count > 0)
    .map((item) => { const info = moodInfo(item.code)!; return { key: item.code, label: info.label, color: info.color, count: item.count }; });
  const tones = data?.topEmotions.filter((item) => item.count > 0)
    .map((item) => { const info = emotionInfo(item.code); return { key: item.code, label: info.label, color: info.color, count: item.count }; }) ?? [];

  return <Screen edges={TAB_EDGES}><View style={styles.stack}>
    <ScreenHeader eyebrow="TỔNG QUAN" title="Những ngày đã qua." />
    <SegmentedControl options={RANGES} value={range} onChange={changeRange} accessibilityLabel="Khoảng thời gian" />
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
      {data.timeline.length ? <PaperCard style={styles.card}>
        <AppText variant="heading">Nhịp viết</AppText>
        <Timeline data={data} />
      </PaperCard> : null}
      <PaperCard style={styles.card}>
        <AppText variant="heading">Tâm trạng bạn chọn</AppText>
        {moods.length ? <Bars items={moods} />
          : <AppText variant="caption">Chọn tâm trạng khi viết, thông tin sẽ xuất hiện ở đây.</AppText>}
      </PaperCard>
      <PaperCard style={styles.card}>
        <AppText variant="heading">Sắc thái trong lời viết</AppText>
        <AppText variant="caption">Sắc thái MyLog nhận ra trong bài đã phân tích; có thể khác tâm trạng bạn chọn.</AppText>
        {tones.length ? <Bars items={tones} /> : <AppText variant="caption">Chưa có bài nào được phân tích sắc thái.</AppText>}
      </PaperCard>
    </> : null}
    <View style={styles.links}>
      <LinkRow icon="bulb-outline" title="Góc nhìn và báo cáo" caption="Xu hướng và bản nhìn lại từ dữ liệu của bạn"
        onPress={() => router.push('/insights')} />
      <LinkRow icon="leaf-outline" title="Chăm sóc bản thân" caption="Mục tiêu và thói quen nhỏ mỗi ngày"
        onPress={() => router.push('/self-care')} />
    </View>
    <AppText variant="caption">Các chỉ số mô tả dữ liệu đã ghi nhận; không dùng để chẩn đoán.</AppText>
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
  columns: { flexDirection: 'row', alignItems: 'flex-end', height: 96, gap: 2 },
  column: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  columnFill: { backgroundColor: Palette.ink, borderTopLeftRadius: 3, borderTopRightRadius: 3, minHeight: 4 },
  columnEmpty: { height: 3, backgroundColor: Palette.muted, minHeight: 3 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.one },
  links: { gap: Spacing.two },
  link: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.card,
    borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  linkPressed: { backgroundColor: Palette.paper },
  linkIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Palette.accent, borderWidth: 2, borderColor: Palette.ink,
    alignItems: 'center', justifyContent: 'center' },
  linkText: { flex: 1, gap: 2 },
});
