import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText, InkFrame } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { HandFont, Palette, Spacing } from '@/constants/theme';
import { formatDay, parseLocalDate } from '@/lib/date';
import type { JournalSummary } from './api';
import { MoodMark } from './mood-mark';
import { useTheme } from '@/providers/ThemeProvider';

const MAX_TAGS = 3;

/** Một bài trong danh sách: tờ giấy viền mực, ngày viết tay bên trái, ruy băng khi yêu thích. */
export function JournalCard({ entry, onPress }: { entry: JournalSummary; onPress: () => void }) {
  const theme = useTheme();
  const mood = moodInfo(entry.moodCode);
  const tags = entry.tags ?? [];
  const day = formatDay(entry.localDate);
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`Mở nhật ký ${entry.title || entry.localDate}`}
    accessibilityHint={[day, mood ? `tâm trạng ${mood.label}` : '', entry.favorite ? 'đã yêu thích' : ''].filter(Boolean).join(', ')}
    onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    {({ pressed }) => <>
      <InkFrame seed={entry.id} fill={theme.paper} pressed={pressed} stacked />
      <View style={styles.day}>
        <AppText style={styles.number} maxFontSizeMultiplier={1.3}>{parseLocalDate(entry.localDate).getDate()}</AppText>
        <AppText variant="caption" style={styles.weekday} maxFontSizeMultiplier={1.2}>{day.split(',')[0]}</AppText>
      </View>
      <View style={[styles.body, entry.favorite && styles.besideRibbon]}>
        <AppText variant="hand" numberOfLines={2} style={!entry.title && styles.untitled}>{entry.title || 'Trang không tiêu đề'}</AppText>
        {mood || tags.length ? <View style={styles.meta}>
          {mood ? <MoodMark label={mood.label} color={mood.color} /> : null}
          {tags.slice(0, MAX_TAGS).map((tag) => <AppText key={tag.id} variant="caption">#{tag.name}</AppText>)}
          {tags.length > MAX_TAGS ? <AppText variant="caption">+{tags.length - MAX_TAGS}</AppText> : null}
        </View> : null}
      </View>
      {entry.favorite ? <Svg width={20} height={36} style={styles.ribbon}>
        <Path d="M1 0V34L10 26L19 34V0" fill="#D8573F" stroke={Palette.ink} strokeWidth={1.8} strokeLinejoin="round" />
      </Svg> : null}
    </>}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: Spacing.three - 2, minHeight: 92, padding: Spacing.three, marginRight: 4, marginBottom: 4 },
  pressed: { transform: [{ translateX: 3 }, { translateY: 3 }] },
  day: { width: 64, alignItems: 'center', paddingRight: Spacing.two + 2, borderRightWidth: 1.5, borderRightColor: '#11111122' },
  number: { fontFamily: HandFont, fontSize: 36, lineHeight: 40 },
  weekday: { textAlign: 'center' },
  body: { flex: 1, gap: 6 },
  besideRibbon: { paddingRight: 28 },
  untitled: { color: Palette.secondary },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three - 4, rowGap: 2 },
  ribbon: { position: 'absolute', top: 1, right: 22 },
});
