import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, PaperCard, SegmentedControl, Skeleton } from '@/components/ui';
import { emotionInfo, moodInfo, TOPICS } from '@/constants/labels';
import { Palette, Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import type { Dashboard } from './api';
import { MetricCard } from './metric-card';
import { average, denseDays, metricTrend, type MetricKey } from './metric-trend';
import { MoodStressChart, type TrendView } from './mood-stress-chart';

export type Range = '7d' | '30d' | '90d';
const RANGES: { value: Range; label: string }[] = [
  { value: '7d', label: '7 ngày' }, { value: '30d', label: '30 ngày' }, { value: '90d', label: '90 ngày' }];
const daysOf = (range: Range) => Number.parseInt(range, 10);
const score = (value: number) => (Math.round(value * 10) / 10).toString().replace('.', ',');
const METRICS = [
  { key: 'moodScore', label: 'Tâm trạng', icon: 'happy-outline', format: (value: number) => `${score(value)}/10` },
  { key: 'stressScore', label: 'Áp lực', icon: 'pulse-outline', format: (value: number) => `${score(value)}/10` },
  { key: 'energyScore', label: 'Năng lượng', icon: 'flash-outline', format: (value: number) => `${score(value)}/10` },
  { key: 'sleepMinutes', label: 'Giấc ngủ', icon: 'moon-outline', format: (value: number) => `${score(value / 60)} giờ` },
] as const;

export const hasData = (data: Dashboard) => METRICS.some(({ key }) => average(data.timeline, key).value !== null)
  || [data.topMoods ?? [], data.topEmotions, data.topTopics].some((items) => items.some((item) => item.count > 0));

/** Số liệu của khoảng đã chọn (spec UC-15): phần chưa có dữ liệu thì ẩn; đang tải và lỗi luôn hiện. */
export function OverviewData({ data, history, error, range, onRange, onRetry }: {
  data: Dashboard | null; history: Dashboard | null; error: boolean; range: Range; onRange: (range: Range) => void; onRetry: () => void;
}) {
  if (data && history && !hasData(data) && !hasData(history)) return <PaperCard style={styles.card}>
    <AppText variant="hand" accessibilityRole="header">Số liệu của bạn sẽ hiện ở đây</AppText>
    <AppText>Viết một bài hoặc check-in hôm nay để bắt đầu.</AppText>
    <AppButton title="Viết bài đầu tiên" onPress={() => router.push('/journal-editor')} />
  </PaperCard>;
  return <View style={styles.stack}>
    <View>
      <AppText variant="hand" accessibilityRole="header">Số liệu của bạn</AppText>
      {data ? <AppText variant="caption">{formatShortDay(data.from)} – {formatShortDay(data.to)}</AppText> : null}
    </View>
    <SegmentedControl options={RANGES} value={range} onChange={onRange} accessibilityLabel="Khoảng thời gian" />
    {error ? <View style={styles.stack}>
      <AppText accessibilityRole="alert">Không tải được số liệu mới nhất.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={onRetry} />
    </View> : null}
    {!data && !error ? <View style={styles.stack} accessibilityRole="progressbar" accessibilityLabel="Đang tải số liệu">
      <Skeleton height={84} /><Skeleton height={180} /></View> : null}
    {data ? hasData(data) ? <Panels data={data} history={history} range={range} />
      : <EmptyRange history={history} range={range} onRange={onRange} /> : null}
  </View>;
}

/** Mời xem khoảng dài hơn; chỉ đề nghị 30 ngày khi khoảng đó thật sự có dữ liệu. */
function EmptyRange({ history, range, onRange }: { history: Dashboard | null; range: Range; onRange: (range: Range) => void }) {
  const recent = !!history && denseDays(history).slice(-30).some((day) => day.journalCount > 0 || METRICS.some(({ key }) => day[key] !== null));
  const next: Range | null = range === '90d' ? null : range === '7d' && recent ? '30d' : '90d';
  return <PaperCard style={styles.card}>
    <AppText>Chưa có dữ liệu trong {daysOf(range)} ngày gần nhất.</AppText>
    {next ? <AppButton title={`Xem ${daysOf(next)} ngày`} variant="secondary" onPress={() => onRange(next)} /> : null}
  </PaperCard>;
}

function Panels({ data, history, range }: { data: Dashboard; history: Dashboard | null; range: Range }) {
  const [chosenView, setChosenView] = useState<TrendView>('both');
  const metrics = METRICS.map((metric) => ({ ...metric, value: average(data.timeline, metric.key).value }));
  const shown = metrics.filter((metric) => metric.value !== null);
  const missing = metrics.filter((metric) => metric.value === null).map((metric) => metric.label.toLowerCase());
  const hasMood = metrics[0].value !== null;
  const hasStress = metrics[1].value !== null;
  const view: TrendView = hasMood && hasStress ? chosenView : hasMood ? 'mood' : 'stress';
  // 90 ngày là toàn bộ dữ liệu đã tải nên không có kỳ trước để so.
  const trend = (key: MetricKey, current: number | null) => history && range !== '90d'
    ? { ...metricTrend(history.timeline, history.to, key, daysOf(range)), current }
    : { current, previous: null, direction: null, good: null };
  const moods = (data.topMoods ?? []).filter((item) => item.count > 0)
    .map((item) => { const info = moodInfo(item.code)!; return { key: item.code, label: info.label, color: info.color, count: item.count }; });
  // Tỉ lệ % bài đã phân tích có sắc thái chính này (API chỉ đếm sắc thái chính, cộng lại bằng số bài).
  const toneTotal = data.topEmotions.reduce((sum, item) => sum + item.count, 0);
  const tones = data.topEmotions.filter((item) => item.count > 0)
    .map((item) => { const info = emotionInfo(item.code); return { key: item.code, label: info.label, color: info.color, count: Math.round((item.count / toneTotal) * 100) }; });
  const topics = data.topTopics.filter((item) => item.count > 0);

  return <>
    {shown.length ? <View style={styles.metrics}>{shown.map(({ key, label, icon, format, value }) =>
      <MetricCard key={key} label={label} icon={icon} trend={trend(key, value)} format={format} />)}</View> : null}
    {shown.length && missing.length ? <AppText variant="caption">Check-in thêm {missing.join(', ')} để xem ở đây.</AppText> : null}
    {hasMood || hasStress ? <PaperCard style={styles.card}>
      <AppText variant="hand" accessibilityRole="header">Xu hướng</AppText>
      {hasMood && hasStress ? <SegmentedControl accessibilityLabel="Chuỗi hiển thị" value={view} onChange={setChosenView}
        options={[{ value: 'both', label: 'Cả hai' }, { value: 'mood', label: 'Tâm trạng' }, { value: 'stress', label: 'Áp lực' }]} /> : null}
      <MoodStressChart days={denseDays(data)} view={view} />
    </PaperCard> : null}
    {moods.length ? <PaperCard style={styles.card}>
      <AppText variant="hand" accessibilityRole="header">Tâm trạng bạn chọn</AppText>
      <AppText variant="caption">Cảm xúc bạn chọn khi viết mỗi bài (số bài).</AppText>
      <Bars items={moods} />
    </PaperCard> : null}
    {tones.length ? <PaperCard style={styles.card}>
      <AppText variant="hand" accessibilityRole="header">Sắc thái trong bài viết</AppText>
      <AppText variant="caption">Sắc thái chính MyLog nhận ra trong lời viết của mỗi bài (% số bài đã phân tích), có thể khác cảm xúc bạn chọn.</AppText>
      <Bars items={tones} unit="%" />
    </PaperCard> : null}
    {topics.length ? <PaperCard style={styles.card}>
      <AppText variant="hand" accessibilityRole="header">Chủ đề nổi bật</AppText>
      <View style={styles.chips}>{topics.map((item) => <Chip key={item.code} label={`${TOPICS[item.code] ?? item.code} × ${item.count}`}
        accessibilityLabel={`${TOPICS[item.code] ?? item.code}: ${item.count} bài`} />)}</View>
    </PaperCard> : null}
  </>;
}

/** Thanh ngang có nhãn chữ và số; màu chỉ để phân biệt thêm. */
function Bars({ items, unit = '' }: { items: { key: string; label: string; color: string; count: number }[]; unit?: string }) {
  const max = unit === '%' ? 100 : Math.max(...items.map((item) => item.count), 1);
  return <View style={styles.bars}>{items.map((item) =>
    <View key={item.key} style={styles.barRow} accessible accessibilityLabel={`${item.label}: ${item.count}${unit}`}>
      <AppText style={styles.barLabel}>{item.label}</AppText>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${Math.max((item.count / max) * 100, 4)}%`, backgroundColor: item.color }]} />
      </View>
      <AppText style={styles.barCount}>{item.count}{unit}</AppText>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  card: { gap: Spacing.three, marginRight: 4, backgroundColor: Palette.surface },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  bars: { gap: Spacing.two },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  barLabel: { width: 96, fontSize: 14, lineHeight: 20 },
  barTrack: { flex: 1, height: 14, borderRadius: 7, backgroundColor: Palette.surface, borderWidth: 1.5, borderColor: Palette.ink, overflow: 'hidden' },
  barFill: { height: '100%', borderRightWidth: 1.5, borderColor: Palette.ink },
  barCount: { minWidth: 44, textAlign: 'right', fontWeight: '700', fontSize: 14 },
});
