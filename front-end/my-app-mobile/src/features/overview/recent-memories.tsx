import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, InkCard } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { HandFont, Palette, Spacing } from '@/constants/theme';
import { listEntries, type JournalSummary } from '@/features/journal/api';
import { MoodMark } from '@/features/journal/mood-mark';
import { formatDay, parseLocalDate } from '@/lib/date';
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
  return <InkCard seed="memories" fill={theme.paper} style={styles.stack}>
    <AppText variant="hand" accessibilityRole="header">Kệ ký ức</AppText>
    {error ? <>
      <AppText variant="caption" accessibilityRole="alert">Chưa tải được các bài gần đây.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={() => setAttempt((value) => value + 1)} />
    </> : null}
    {entries.map((entry, index) => {
      const mood = moodInfo(entry.moodCode);
      const date = parseLocalDate(entry.localDate);
      return <Pressable key={entry.id} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/journal-entry/[id]', params: { id: entry.id } })}
        accessibilityLabel={`${entry.title?.trim() || 'Bài không có tiêu đề'}, ${formatDay(entry.localDate)}${mood ? `, ${mood.label}` : ''}`}
        style={({ pressed }) => [styles.row, index > 0 && styles.line, pressed && styles.pressed]}>
        <View style={styles.day}>
          <AppText style={styles.number} maxFontSizeMultiplier={1.3}>{date.getDate()}</AppText>
          <AppText variant="caption" maxFontSizeMultiplier={1.3} numberOfLines={1}>Th {date.getMonth() + 1}</AppText>
        </View>
        <View style={styles.flex}>
          <AppText style={styles.bold} numberOfLines={2}>{entry.title?.trim() || 'Bài không có tiêu đề'}</AppText>
          {mood ? <MoodMark label={mood.label} color={mood.color} /> : null}
        </View>
      </Pressable>;
    })}
  </InkCard>;
}

const styles = StyleSheet.create({
  stack: { gap: 0, paddingBottom: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, minHeight: 60, paddingVertical: Spacing.two + 2 },
  line: { borderTopWidth: 1, borderTopColor: '#11111126' },
  pressed: { opacity: 0.55 },
  day: { width: 48, alignItems: 'center' },
  number: { fontFamily: HandFont, fontSize: 30, lineHeight: 34, color: Palette.ink },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
