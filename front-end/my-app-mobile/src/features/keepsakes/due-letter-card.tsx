import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, IconButton } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { dismissLetterCard, listLetters, type LetterSummary } from './api';
import { useTheme } from '@/providers/ThemeProvider';

/** Thẻ nhỏ ở Tổng quan khi có thư đến ngày mở (UC-18). Tải lỗi thì im lặng. */
export function DueLetterCard() {
  const theme = useTheme();
  const [due, setDue] = useState<LetterSummary | null>(null);
  const load = useCallback(() => listLetters().then((letters) => setDue(letters.find((letter) => letter.showDueCard) ?? null)).catch(() => {}), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (!due) return null;
  return <View style={[styles.card, { backgroundColor: theme.notes[0] }]}>
    <View style={styles.flex}>
      <AppText variant="hand" style={styles.title}>Bạn có một lá thư đã đến ngày mở.</AppText>
      {due.title ? <AppText>{due.title}</AppText> : null}
      <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/keepsakes')}>
        <AppText style={styles.linkText}>Mở Hộp lưu giữ</AppText></Pressable>
    </View>
    <IconButton icon="close" label="Đóng thẻ báo thư" onPress={() => { setDue(null); dismissLetterCard(due.id).catch(() => {}).finally(() => void load()); }} />
  </View>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: Spacing.three, paddingTop: Spacing.two, borderWidth: 2,
    borderColor: Palette.ink, borderRadius: Radius.control },
  flex: { flex: 1, paddingTop: Spacing.one },
  title: { fontSize: 21, lineHeight: 28 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontWeight: '700', textDecorationLine: 'underline' },
});
