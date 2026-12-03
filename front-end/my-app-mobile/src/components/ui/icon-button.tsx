import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';
import { Palette, Radius } from '@/constants/theme';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  /** Bắt buộc: tên đọc cho screen reader. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'plain' | 'filled';
  color?: string;
};

export function IconButton({ icon, label, onPress, disabled, variant = 'plain', color = Palette.ink }: Props) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} hitSlop={6}
    style={({ pressed }) => [styles.base, variant === 'filled' && styles.filled, pressed && styles.pressed, disabled && styles.disabled]}>
    <Ionicons name={icon} size={22} color={color} />
  </Pressable>;
}

const styles = StyleSheet.create({
  base: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.control },
  filled: { borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  pressed: { backgroundColor: Palette.muted },
  disabled: { opacity: 0.4 },
});
