import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { HandFont, Palette, Spacing } from '@/constants/theme';
import type { MetricKey, MetricTrend } from './metric-trend';

/** Nền phân biệt từng chỉ số như web, không mang nghĩa tốt hay xấu. Góc bo lệch nhau cho đỡ cứng. */
const TINTS: Record<MetricKey, { backgroundColor: string; radius: [number, number, number, number] }> = {
  moodScore: { backgroundColor: '#DDF3C4', radius: [15, 9, 11, 8] }, stressScore: { backgroundColor: '#FBD9C6', radius: [9, 16, 8, 12] },
  energyScore: { backgroundColor: '#FBEAAE', radius: [8, 11, 9, 16] }, sleepMinutes: { backgroundColor: '#E2D8F7', radius: [12, 8, 16, 9] },
};

type Props = {
  metric: MetricKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  trend: MetricTrend;
  /** Đổi giá trị gốc (điểm hoặc phút) sang chữ hiển thị, ví dụ "7,2/10" hay "7,5 giờ". */
  format: (value: number) => string;
};

/** Một chỉ số trung bình 30 ngày kèm so sánh với 30 ngày trước đó, như `MetricCard` của web. */
export function MetricCard({ metric, label, icon, trend, format }: Props) {
  const value = trend.current === null ? 'Chưa có dữ liệu' : format(trend.current);
  const comparison = trend.direction === null ? 'Chưa đủ dữ liệu để so sánh'
    : trend.direction === 'same' ? 'Gần như kỳ trước' : `Kỳ trước: ${format(trend.previous as number)}`;
  const arrow = trend.direction === 'up' ? 'arrow-up' : trend.direction === 'down' ? 'arrow-down' : null;
  const color = trend.good === null ? Palette.secondary : trend.good ? '#2E7D32' : '#B26A00';
  const { backgroundColor, radius } = TINTS[metric];
  return <View style={[styles.card, { backgroundColor, borderTopLeftRadius: radius[0], borderTopRightRadius: radius[1],
    borderBottomRightRadius: radius[2], borderBottomLeftRadius: radius[3] }]} accessible accessibilityLabel={`${label}: ${value}. ${comparison}.`}>
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={Palette.ink} />
      <AppText variant="caption" style={styles.label}>{label}</AppText>
    </View>
    <AppText variant="hand" style={trend.current === null ? undefined : styles.value}>{value}</AppText>
    <View style={styles.row}>
      {arrow ? <Ionicons name={arrow} size={13} color={color} /> : null}
      <AppText variant="caption" style={styles.flex}>{comparison}</AppText>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { flexBasis: '45%', flexGrow: 1, gap: 2, padding: Spacing.two + 4 },
  value: { fontFamily: HandFont, fontSize: 31, lineHeight: 38 },
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { color: Palette.ink, marginLeft: 6 },
  flex: { flex: 1, marginLeft: 2 },
});
