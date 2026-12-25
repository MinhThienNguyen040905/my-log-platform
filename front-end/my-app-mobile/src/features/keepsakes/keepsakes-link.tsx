import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';

/** Lối vào Hộp lưu giữ ở tab Tôi và Góc thấu hiểu. */
export function KeepsakesLink() {
  const theme = useTheme();
  return <Pressable accessibilityRole="link" accessibilityLabel="Hộp lưu giữ: thư, tiến bộ nhỏ, thành tựu" onPress={() => router.push('/keepsakes')}
    style={({ pressed }) => [styles.row, { backgroundColor: theme.notes[0] }, pressed && styles.pressed]}>
    <Ionicons name="archive-outline" size={24} color={Palette.ink} />
    <View style={styles.flex}>
      <AppText style={styles.bold}>Hộp lưu giữ</AppText>
      <AppText variant="caption">Thư, tiến bộ nhỏ, thành tựu</AppText>
    </View>
    <Ionicons name="chevron-forward" size={20} color={Palette.ink} />
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 60, padding: Spacing.three - 4, borderWidth: 2,
    borderColor: Palette.ink, borderRadius: Radius.control },
  pressed: { backgroundColor: Palette.muted },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
