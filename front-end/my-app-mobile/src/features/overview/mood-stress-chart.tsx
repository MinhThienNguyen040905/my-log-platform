import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { AppText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import type { DailyMetric } from './api';
import { movingAverage } from './metric-trend';
import { useTheme } from '@/providers/ThemeProvider';

export type TrendView = 'both' | 'mood' | 'stress';
const HEIGHT = 200;
const PAD = { top: 10, right: 8, bottom: 22, left: 24 };
const TICKS = [0, 2, 4, 6, 8, 10];

const oneDecimal = (value: number) => (Math.round(value * 10) / 10).toString().replace('.', ',');

/**
 * Điểm từng ngày là chấm mờ, đường đậm là trung bình 7 ngày để thấy hướng đi dù số liệu từng ngày dao động
 * (giống web). Không tô vùng: hai chuỗi không che nhau. Trục ngày đủ mọi ngày trong khoảng đã chọn.
 */
export function MoodStressChart({ days, view }: { days: Pick<DailyMetric, 'date' | 'moodScore' | 'stressScore'>[]; view: TrendView }) {
  const theme = useTheme();
  /** Cùng màu với `MoodStressTrendChart` của web. */
  const series = { mood: { line: theme.chartMood, label: 'Tâm trạng' }, stress: { line: theme.chartStress, label: 'Áp lực' } };
  const [width, setWidth] = useState(0);
  const shown = (['mood', 'stress'] as const).filter((key) => view === 'both' || view === key);
  const values = { mood: days.map((day) => day.moodScore), stress: days.map((day) => day.stressScore) };
  const averages = { mood: movingAverage(values.mood), stress: movingAverage(values.stress) };
  const hasData = shown.some((key) => values[key].some((value) => value !== null));

  if (!hasData) return <View style={styles.empty}>
    <Ionicons name="sparkles-outline" size={22} color={Palette.secondary} />
    <AppText variant="caption">Chưa có đủ điểm dữ liệu cảm xúc để hiển thị.</AppText>
  </View>;

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (days.length > 1 ? (index / (days.length - 1)) * plotW : plotW / 2);
  const y = (value: number) => PAD.top + plotH - (value / 10) * plotH;
  const path = (points: (number | null)[]) => points.reduce<string>((d, value, index) =>
    value === null ? d : `${d}${d ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`, '');
  const latest = (key: 'mood' | 'stress') => [...averages[key]].reverse().find((value) => value !== null) ?? null;
  const summary = shown.map((key) => {
    const value = latest(key);
    return value === null ? null : `${series[key].label} trung bình 7 ngày gần nhất ${oneDecimal(value)} trên 10`;
  }).filter(Boolean).join('. ');
  const mid = Math.floor((days.length - 1) / 2);
  // Xem một chuỗi: chú thích mang màu của chuỗi đó; xem cả hai: chú thích trung tính kèm ô màu từng chuỗi.
  const single = view === 'both' ? null : series[view];

  return <View style={styles.stack}>
    <View accessible accessibilityRole="image" accessibilityLabel={`Biểu đồ xu hướng từ ${formatShortDay(days[0].date)} đến ${
      formatShortDay(days[days.length - 1].date)}. ${summary}.`} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={styles.plot}>
      {width ? <Svg width={width} height={HEIGHT}>
        {TICKS.map((tick) => <Line key={tick} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)}
          stroke="#D9D7D2" strokeWidth={1} strokeDasharray="3 3" />)}
        {TICKS.map((tick) => <SvgText key={`t${tick}`} x={PAD.left - 6} y={y(tick) + 4} fontSize={10} fontWeight="700"
          fill={Palette.ink} textAnchor="end">{tick}</SvgText>)}
        {[0, mid, days.length - 1].filter((index, i, all) => all.indexOf(index) === i).map((index) =>
          <SvgText key={`d${index}`} x={x(index)} y={HEIGHT - 6} fontSize={10} fontWeight="700" fill={Palette.ink}
            textAnchor={index === 0 ? 'start' : index === days.length - 1 ? 'end' : 'middle'}>{formatShortDay(days[index].date)}</SvgText>)}
        {shown.map((key) => <Path key={`${key}-daily`} d={path(values[key])} stroke={series[key].line} strokeOpacity={0.18}
          strokeWidth={1} fill="none" />)}
        {shown.flatMap((key) => values[key].map((value, index) => value === null ? null
          : <Circle key={`${key}-${index}`} cx={x(index)} cy={y(value)} r={3} fill={series[key].line} fillOpacity={0.3}
            stroke={series[key].line} strokeWidth={1} />))}
        {shown.map((key) => <Path key={`${key}-avg`} d={path(averages[key])} stroke={series[key].line} strokeWidth={3} strokeDasharray={key === 'stress' ? '7 6' : undefined}
          strokeLinejoin="round" strokeLinecap="round" fill="none" />)}
      </Svg> : <View style={{ height: HEIGHT }} />}
    </View>
    <View style={styles.legend}>
      <View style={styles.legendItem}><View style={[styles.legendLine, single && { backgroundColor: single.line }]} />
        <AppText variant="caption">Trung bình 7 ngày</AppText></View>
      <View style={styles.legendItem}><View style={[styles.legendDot, single && { backgroundColor: single.line, borderColor: single.line }]} />
        <AppText variant="caption">Từng ngày</AppText></View>
      {view === 'both' ? (['mood', 'stress'] as const).map((key) => <View key={key} style={styles.legendItem}>
        <View style={[styles.legendSwatch, { backgroundColor: series[key].line, borderColor: series[key].line }]} />
        <AppText variant="caption">{series[key].label}</AppText></View>) : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  plot: { borderRadius: 14, borderWidth: 1.5, borderColor: Palette.ink, backgroundColor: Palette.surface, overflow: 'hidden' },
  empty: { height: 120, alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one },
  legendItem: { flexDirection: 'row', alignItems: 'center' },
  legendLine: { width: 20, height: 3, borderRadius: 2, backgroundColor: Palette.ink, marginRight: 6 },
  legendSwatch: { width: 14, height: 8, borderRadius: 2, borderWidth: 2, marginRight: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: Palette.ink, backgroundColor: Palette.muted, marginRight: 6 },
});
