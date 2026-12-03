import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import { AMBIENT_TRACKS, type AmbientTrackInfo } from './ambient-script';

/**
 * Âm thanh gợi ý theo tâm trạng vừa chọn, cùng bảng `MOOD_TRACK_SUGGESTIONS` của web (mã mobile dùng `very-bad`).
 * Chỉ là lời mời: không bao giờ tự phát (COMPANION_UI_PLAN.md §2.5).
 */
const MOOD_TRACK_SUGGESTIONS: Record<string, string[]> = {
  angry: ['rain', 'ocean'],
  sad: ['fireplace', 'lofi-piano'],
  'very-bad': ['fireplace', 'lofi-piano'],
  happy: ['cafe', 'lofi-piano'],
};

/** Bài gợi ý cho tâm trạng; không gợi ý khi đang phát một bài trong nhóm đó. */
export function suggestedTrack(mood: string | null, playing: string | null): AmbientTrackInfo | null {
  const ids = mood ? MOOD_TRACK_SUGGESTIONS[mood] : undefined;
  if (!ids || (playing && ids.includes(playing))) return null;
  return AMBIENT_TRACKS.find((track) => track.id === ids[0]) ?? null;
}

type ChipProps = { track: AmbientTrackInfo; playing: boolean; onPress: () => void; onDismiss: () => void };

/** "Gợi ý nghe: …" như `AmbientSuggestionChip` của web; khi đang phát thì thành thanh "Đang phát … · Dừng". */
export function AmbientChip({ track, playing, onPress, onDismiss }: ChipProps) {
  return <View style={[styles.chip, playing && styles.playing]}>
    <Pressable accessibilityRole="button" accessibilityLabel={playing ? `Dừng ${track.title}` : `Phát gợi ý: ${track.title}`}
      onPress={() => { tapFeedback(); onPress(); }} style={styles.main} hitSlop={4}>
      <Ionicons name={playing ? 'pause-circle' : 'musical-notes-outline'} size={18} color={Palette.ink} />
      <AppText style={styles.text} numberOfLines={1}>{playing ? `Đang phát: ${track.title}` : `Gợi ý nghe: ${track.title}`}</AppText>
    </Pressable>
    {!playing ? <Pressable accessibilityRole="button" accessibilityLabel="Ẩn gợi ý nhạc nền" onPress={onDismiss} style={styles.close}
      hitSlop={6}>
      <Ionicons name="close" size={18} color={Palette.ink} />
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', minHeight: 44, borderRadius: 14, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: '#EAF6FF', paddingLeft: Spacing.two, marginTop: Spacing.two },
  playing: { backgroundColor: Palette.accent },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  text: { flex: 1, marginLeft: 6, fontWeight: '700', fontSize: 14 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
