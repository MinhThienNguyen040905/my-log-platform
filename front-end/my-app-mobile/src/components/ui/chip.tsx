import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from './app-text';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';

type Props = {
  label: string;
  /** Chấm màu đi kèm nhãn chữ (tâm trạng, cảm xúc). */
  dotColor?: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  role?: 'radio' | 'checkbox' | 'button';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/** Chip nhỏ: chỉ đọc khi không có `onPress`, có thể chọn khi có. */
export function Chip({ label, dotColor, selected = false, onPress, disabled, role = 'radio', accessibilityLabel, style }: Props) {
  const content = <>
    {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
    <AppText style={styles.label} numberOfLines={1}>{label}</AppText>
  </>;
  if (!onPress) return <View style={[styles.base, styles.static, style]} accessibilityLabel={accessibilityLabel ?? label}>{content}</View>;
  return <Pressable accessibilityRole={role} accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={role === 'checkbox' ? { checked: selected, disabled } : { selected, disabled }}
    disabled={disabled} hitSlop={4}
    onPress={() => { tapFeedback(); onPress(); }}
    style={({ pressed }) => [styles.base, styles.interactive, selected && styles.selected, pressed && styles.pressed,
      disabled && styles.disabled, style]}>
    {content}
  </Pressable>;
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 2, borderColor: Palette.ink,
    paddingHorizontal: Spacing.three - 4, alignSelf: 'flex-start', maxWidth: '100%' },
  static: { minHeight: 28, backgroundColor: Palette.surface, borderWidth: 1.5 },
  interactive: { minHeight: 44, backgroundColor: Palette.surface },
  selected: { backgroundColor: Palette.accent },
  pressed: { transform: [{ translateY: 1 }] },
  disabled: { opacity: 0.5 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: Palette.ink },
  /** Nhãn dài hơn màn hình (tên mục tiêu) thì rút gọn thay vì tràn ngang. */
  label: { flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '600' },
});
