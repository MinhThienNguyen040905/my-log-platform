import { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Palette, Radius, Spacing } from '@/constants/theme';

/** Khối giữ chỗ khi đang tải; nhấp nháy nhẹ, đứng yên khi người dùng bật giảm chuyển động. */
export function Skeleton({ width = '100%', height = 16 }: { width?: DimensionValue; height?: number }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0.55);
  useEffect(() => {
    if (!reduced) opacity.value = withRepeat(withTiming(1, { duration: 800 }), -1, true);
  }, [opacity, reduced]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.block, { width, height }, animated]} />;
}

/** Thẻ giả lập danh sách nhật ký khi tải lần đầu. */
export function CardSkeleton({ count = 3 }: { count?: number }) {
  return <View style={styles.list} accessibilityLabel="Đang tải" accessibilityRole="progressbar">
    {Array.from({ length: count }, (_, index) => <View key={index} style={styles.card}>
      <Skeleton width="40%" height={12} /><Skeleton width="75%" height={20} /><Skeleton width="30%" height={14} />
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  block: { backgroundColor: Palette.muted, borderRadius: 6 },
  list: { gap: Spacing.three },
  card: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card, borderWidth: 2,
    borderColor: Palette.muted, backgroundColor: Palette.surface },
});
