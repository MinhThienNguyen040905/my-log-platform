import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, SegmentedControl, Sheet } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import type { AmbientPlayer } from './ambient-player';
import { AMBIENT_TRACKS } from './ambient-script';
import { BreathingExercise, type useBreathingTimer } from './breathing';

export type CalmingTab = 'BREATHING' | 'MUSIC';
/** Câu mở đầu cố định của "Viết xả" (cùng câu với web, đã duyệt, không do AI viết). */
export const VENT_PROMPT_TEXT = 'Điều làm mình bực nhất hôm nay là…';

type Props = {
  visible: boolean;
  tab: CalmingTab;
  onTabChange: (tab: CalmingTab) => void;
  onClose: () => void;
  breathing: ReturnType<typeof useBreathingTimer>;
  player: AmbientPlayer;
  onVent: () => void;
};

/** Công cụ dịu: không gọi mạng, không cần consent (spec 10-companion, UC-07 mục 7). */
export function CalmingSheet({ visible, tab, onTabChange, onClose, breathing, player, onVent }: Props) {
  return <Sheet visible={visible} title="Công cụ dịu" onClose={onClose}>
    <SegmentedControl accessibilityLabel="Công cụ" value={tab} onChange={onTabChange}
      options={[{ value: 'BREATHING', label: 'Thở 2 phút' }, { value: 'MUSIC', label: 'Âm thanh dịu' }]} />
    {tab === 'BREATHING' ? <BreathingExercise {...breathing} /> : <View style={styles.tracks}>
      <AppText variant="caption">Âm thanh được tạo ngay trên máy, không tải về. Chạm để phát hoặc dừng.</AppText>
      {AMBIENT_TRACKS.map((track) => {
        const active = player.playing === track.id;
        return <Pressable key={track.id} accessibilityRole="button" accessibilityState={{ selected: active }}
          accessibilityLabel={`${active ? 'Dừng' : 'Phát'} ${track.title}`}
          onPress={() => { tapFeedback(); if (active) player.stop(); else player.play(track.id); }}
          style={[styles.track, active && styles.trackActive]}>
          <Ionicons name={active ? 'pause-circle' : 'play-circle-outline'} size={30} color={Palette.ink} />
          <View style={styles.flex}><AppText style={styles.trackTitle}>{track.title}</AppText>
            <AppText variant="caption">{track.description}</AppText></View>
        </Pressable>;
      })}
    </View>}
    <View style={styles.vent}>
      <AppText variant="caption">Cần trút bớt? Chèn một câu mở đầu vào bài rồi viết tiếp.</AppText>
      <AppButton title="Viết xả ra trang" variant="secondary" onPress={() => { onVent(); onClose(); }} />
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  tracks: { gap: Spacing.two },
  track: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.card,
    borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  trackActive: { backgroundColor: Palette.accent },
  trackTitle: { fontWeight: '700' },
  flex: { flex: 1 },
  vent: { gap: Spacing.two, paddingTop: Spacing.two, borderTopWidth: 2, borderTopColor: Palette.muted },
});
