import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Chip } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatDay } from '@/lib/date';
import type { JournalSummary } from './api';
import { useTheme } from '@/providers/ThemeProvider';

const MAX_TAGS = 3;

export function JournalCard({ entry, onPress }: { entry: JournalSummary; onPress: () => void }) {
  const theme = useTheme();
  const mood = moodInfo(entry.moodCode);
  const tags = entry.tags ?? [];
  const title = entry.title || 'Trang không tiêu đề';
  const day = formatDay(entry.localDate);
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`Mở nhật ký ${entry.title || entry.localDate}`}
    accessibilityHint={[day, mood ? `tâm trạng ${mood.label}` : '', entry.favorite ? 'đã yêu thích' : ''].filter(Boolean).join(', ')}
    onPress={onPress} style={({ pressed }) => [styles.card, { backgroundColor: theme.paper }, pressed && styles.pressed]}>
    <View style={styles.top}>
      <AppText variant="eyebrow" style={styles.date}>{day.toUpperCase()}</AppText>
      {entry.favorite ? <Ionicons name="bookmark" size={18} color={Palette.ink} accessibilityElementsHidden /> : null}
    </View>
    <AppText variant="title" numberOfLines={2} style={!entry.title && styles.untitled}>{title}</AppText>
    {mood || tags.length ? <View style={styles.meta}>
      {mood ? <Chip label={mood.label} dotColor={mood.color} /> : null}
      {tags.slice(0, MAX_TAGS).map((tag) => <Chip key={tag.id} label={`#${tag.name}`} />)}
      {tags.length > MAX_TAGS ? <AppText variant="caption">+{tags.length - MAX_TAGS}</AppText> : null}
    </View> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.card,
    padding: Spacing.three, gap: Spacing.two, marginRight: 4,
    shadowColor: Palette.ink, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], shadowOpacity: 0, elevation: 0 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  date: { color: Palette.secondary },
  untitled: { color: Palette.secondary, fontStyle: 'italic' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
});
