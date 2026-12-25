import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, SegmentedControl, Sheet } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { KeepsakeNotes } from '@/features/keepsakes/keepsake-notes';
import { tapFeedback } from '@/lib/haptics';
import type { AmbientPlayer } from './ambient-player';
import { AMBIENT_TRACKS } from './ambient-script';
import { BreathingExercise, type useBreathingTimer } from './breathing';
import { CalmPlay } from './calm-play';

export type CalmingTab = 'BREATHING' | 'MUSIC' | 'PLAY' | 'NOTES';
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
  timezone: string;
  onOpenKeepsakes: () => void;
};

/** Công cụ dịu (spec UC-07 mục 7, UC-34): không cần consent; chỉ thẻ Lời nhắn gọi mạng, khi được mở. */
export function CalmingSheet({ visible, tab, onTabChange, onClose, breathing, player, onVent, timezone, onOpenKeepsakes }: Props) {
  /** Chơi dịu đang phủ kín màn hình. */
  const [full, setFull] = useState(false);
  const close = () => { setFull(false); onClose(); };
  const breathe = () => { setFull(false); onTabChange('BREATHING'); if (!breathing.running) breathing.start(); };
  return <Sheet visible={visible} title={full ? 'Chơi dịu' : 'Công cụ dịu'} onClose={close} full={full} onBack={full ? () => setFull(false) : undefined}>
    {full ? null : <SegmentedControl accessibilityLabel="Công cụ" value={tab} onChange={onTabChange}
      options={[{ value: 'BREATHING', label: 'Thở' }, { value: 'MUSIC', label: 'Nhạc' }, { value: 'PLAY', label: 'Chơi dịu' }, { value: 'NOTES', label: 'Lời nhắn' }]} />}
    {tab === 'PLAY' ? <CalmPlay key="play" full={full} onFullChange={setFull} onBreathe={breathe} onBackToWriting={close} />
      : tab === 'NOTES' ? <KeepsakeNotes timezone={timezone} onOpenBox={() => { close(); onOpenKeepsakes(); }} />
      : tab === 'BREATHING' ? <BreathingExercise {...breathing} /> : <View style={styles.tracks}>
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
    {tab === 'BREATHING' || tab === 'MUSIC' ? <View style={styles.vent}>
      <AppText variant="caption">Cần trút bớt? Chèn một câu mở đầu vào bài rồi viết tiếp.</AppText>
      <AppButton title="Viết xả ra trang" variant="secondary" onPress={() => { onVent(); close(); }} />
    </View> : null}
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
