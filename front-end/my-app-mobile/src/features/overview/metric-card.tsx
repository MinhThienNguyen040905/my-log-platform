import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import type { MetricTrend } from './metric-trend';

type Props = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  trend: MetricTrend;
  /** Đổi giá trị gốc (điểm hoặc phút) sang chữ hiển thị, ví dụ "7,2/10" hay "7,5 giờ". */
  format: (value: number) => string;
};

/** Một chỉ số trung bình 30 ngày kèm so sánh với 30 ngày trước đó, như `MetricCard` của web. */
export function MetricCard({ label, icon, trend, format }: Props) {
  const value = trend.current === null ? 'Chưa có dữ liệu' : format(trend.current);
  const comparison = trend.direction === null ? 'Chưa đủ dữ liệu để so sánh'
    : trend.direction === 'same' ? 'Gần như 30 ngày trước' : `30 ngày trước: ${format(trend.previous as number)}`;
  const arrow = trend.direction === 'up' ? 'arrow-up' : trend.direction === 'down' ? 'arrow-down' : null;
  const color = trend.good === null ? Palette.secondary : trend.good ? '#2E7D32' : '#B26A00';
  return <View style={styles.card} accessible accessibilityLabel={`${label}: ${value}. ${comparison}.`}>
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={Palette.ink} />
      <AppText variant="caption" style={styles.label}>{label}</AppText>
    </View>
    <AppText variant="heading">{value}</AppText>
    <View style={styles.row}>
      {arrow ? <Ionicons name={arrow} size={13} color={color} /> : null}
      <AppText variant="caption" style={styles.flex}>{comparison}</AppText>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { flexBasis: '47%', flexGrow: 1, gap: 2, padding: Spacing.two + 4, borderRadius: Radius.control, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.surface },
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { color: Palette.ink, marginLeft: 6 },
  flex: { flex: 1, marginLeft: 2 },
});
