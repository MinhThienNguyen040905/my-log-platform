import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { THEME_COLORS, THEMES, type ThemeName } from '@/constants/themes';
import { tapFeedback } from '@/lib/haptics';
import { useThemeChoice } from '@/providers/ThemeProvider';

const LABELS: Record<ThemeName, { name: string; mood: string }> = {
  paper: { name: 'Giấy mực', mood: 'Kem giấy và mực đen' },
  moss: { name: 'Vườn rêu', mood: 'Ấm, xanh rêu' },
  night: { name: 'Trời đêm', mood: 'Yên, xanh đêm' },
};

/** Chọn màu giao diện (spec UC-04): đổi ngay, lưu vào hồ sơ, dùng chung với web. */
export function ThemePicker() {
  const { name, saving, choose } = useThemeChoice();
  const [failed, setFailed] = useState(false);
  const pick = (theme: ThemeName) => {
    if (theme === name) return;
    tapFeedback(); setFailed(false);
    choose(theme).catch(() => setFailed(true));
  };
  return <View style={styles.wrap}>
    <AppText variant="heading" accessibilityRole="header">Màu giao diện</AppText>
    <AppText variant="caption">Đổi màu cho cả ứng dụng. Lựa chọn được lưu ngay và theo bạn sang thiết bị khác.</AppText>
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Màu giao diện">
      {THEMES.map((theme) => {
        const { name: label, mood } = LABELS[theme], selected = theme === name;
        return <Pressable key={theme} accessibilityRole="radio" accessibilityLabel={`${label}: ${mood}`} disabled={saving}
          accessibilityState={{ selected, disabled: saving }} onPress={() => pick(theme)} style={[styles.option, selected && styles.selected]}>
          <ShelfPreview theme={theme} />
          <View style={styles.flex}><AppText style={styles.bold}>{label}</AppText><AppText variant="caption">{mood}</AppText></View>
          {selected ? <Ionicons name="checkmark" size={22} color={Palette.ink} /> : null}
        </Pressable>;
      })}
    </View>
    {failed ? <AppText accessibilityRole="alert" style={styles.error}>Chưa lưu được màu giao diện. Bạn thử lại nhé.</AppText> : null}
  </View>;
}

function ShelfPreview({ theme }: { theme: ThemeName }) {
  const colors = THEME_COLORS[theme];
  return <View style={[styles.shelf, { backgroundColor: colors.shelf }]}>
    <View style={styles.books}>
      {[Palette.accent, ...colors.covers.slice(0, 5).map((cover) => cover.background)].map((backgroundColor, index) =>
        <View key={index} style={[styles.book, { backgroundColor, height: 24 + (index * 7) % 11 }]} />)}
    </View>
    <View style={[styles.board, { backgroundColor: colors.board }]} />
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 4, padding: Spacing.two, borderWidth: 2, borderColor: Palette.ink,
    borderRadius: Radius.control, backgroundColor: Palette.surface },
  selected: { borderWidth: 3 },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
  shelf: { width: 104, borderWidth: 2, borderColor: Palette.ink, borderRadius: 8, overflow: 'hidden', paddingTop: Spacing.two },
  books: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 36, paddingHorizontal: Spacing.two },
  book: { flex: 1, borderWidth: 1.5, borderBottomWidth: 0, borderColor: Palette.ink, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  board: { height: 7, borderTopWidth: 1.5, borderColor: Palette.ink },
});
