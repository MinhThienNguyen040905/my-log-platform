import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { listEntries, type JournalSummary } from '@/features/journal/api';
import { formatDay } from '@/lib/date';
import { useTheme } from '@/providers/ThemeProvider';

/** Bốn bài gần nhất. Chưa có bài nào thì không hiện gì. */
export function RecentMemories() {
  const theme = useTheme();
  const [entries, setEntries] = useState<JournalSummary[]>([]);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    void listEntries(undefined, { limit: '4' })
      .then((page) => { if (active) { setEntries(page.items); setError(false); } })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  // `attempt` chỉ để tải lại khi bấm Thử lại.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]));
  if (!entries.length && !error) return null;
  return <View style={styles.stack}>
    <AppText variant="hand" accessibilityRole="header">Kệ ký ức</AppText>
    {error ? <>
      <AppText variant="caption" accessibilityRole="alert">Chưa tải được các bài gần đây.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={() => setAttempt((value) => value + 1)} />
    </> : null}
    {entries.map((entry) => {
      const mood = moodInfo(entry.moodCode);
      return <Pressable key={entry.id} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/journal-entry/[id]', params: { id: entry.id } })}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.paper }]}>
        <View style={styles.flex}>
          <AppText style={styles.bold} numberOfLines={2}>{entry.title?.trim() || 'Bài không có tiêu đề'}</AppText>
          <AppText variant="caption">{formatDay(entry.localDate)}{mood ? ` · ${mood.label}` : ''}</AppText>
        </View>
        <Ionicons name="chevron-forward" size={20} color={Palette.ink} />
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 60, paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
