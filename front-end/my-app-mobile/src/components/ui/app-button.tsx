import { Pressable, StyleSheet, type PressableProps } from 'react-native';
import { AppText } from './app-text';
import { Palette, Radius, Spacing } from '@/constants/theme';

type Props = PressableProps & { title: string; variant?: 'primary' | 'secondary'; loading?: boolean };
export function AppButton({ title, variant = 'primary', loading = false, disabled, style, ...props }: Props) {
  const inactive = disabled || loading;
  const label = loading ? 'ĐANG XỬ LÝ…' : title;
  return <Pressable
    {...props}
    accessibilityRole="button"
    accessibilityLabel={props.accessibilityLabel ?? title}
    accessibilityState={{ disabled: inactive, busy: loading }}
    disabled={inactive}
    style={(state) => [styles.base, variant === 'primary' ? styles.primary : styles.secondary,
      state.pressed && !inactive && styles.pressed, inactive && styles.inactive,
      typeof style === 'function' ? style(state) : style]}
  >
    <AppText variant="eyebrow" style={styles.label}>{label}</AppText>
  </Pressable>;
}

// `boxShadow` thay cho `elevation`: Android chỉ vẽ `elevation` thành bóng mờ, không lệch cứng như thiết kế.
const styles = StyleSheet.create({
  base: { minHeight: 52, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Palette.ink,
    borderRadius: Radius.control, marginRight: 4, marginBottom: 4 },
  primary: { backgroundColor: Palette.accent, boxShadow: `4px 4px 0 ${Palette.ink}` },
  secondary: { backgroundColor: Palette.surface },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  inactive: { opacity: 0.5 },
  // Giãn hết bề ngang nút: chữ co theo nội dung có lúc bị Android đo hẹp hơn lúc vẽ, xuống dòng và mất từ cuối.
  label: { alignSelf: 'stretch', textAlign: 'center', letterSpacing: 0.5 },
});
