import Ionicons from '@expo/vector-icons/Ionicons';
import { View, StyleSheet } from 'react-native';
import { AppButton } from './app-button';
import { AppText } from './app-text';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';

type Props = { title: string; message?: string; onRetry?: () => void; icon?: keyof typeof Ionicons.glyphMap };
export function StatusView({ title, message, onRetry, icon }: Props) {
  const theme = useTheme();
  return <View style={styles.container} accessibilityRole="summary">
    {icon ? <View style={[styles.badge, { backgroundColor: theme.paper }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Ionicons name={icon} size={26} color={Palette.ink} /></View> : null}
    <AppText variant="heading" style={styles.center}>{title}</AppText>
    {message ? <AppText variant="caption" style={styles.center}>{message}</AppText> : null}
    {onRetry ? <AppButton title="Thử lại" variant="secondary" onPress={onRetry} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { paddingVertical: Spacing.five, gap: Spacing.two, alignItems: 'center' },
  badge: { width: 56, height: 56, borderRadius: Radius.card, borderWidth: 2, borderColor: Palette.ink,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two,
    transform: [{ rotate: '-4deg' }] },
  center: { textAlign: 'center' },
});
