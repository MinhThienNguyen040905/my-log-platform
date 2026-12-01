import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { AppText } from '@/components/ui';
import { MOODS } from '@/constants/labels';
import { Palette } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';

/** Cùng thứ tự với web (`JOURNAL_EMOTION_ORDER`): từ tệ nhất đến tốt nhất. */
export const MOOD_ORDER = ['very-bad', 'sad', 'angry', 'neutral', 'happy'] as const;

type Props = { value: string; onChange: (code: string) => void };

/**
 * Thanh pin tâm trạng như `MoodBattery` của web: chạm hoặc kéo ngang để chọn, chạm lại mức đang chọn để bỏ.
 * Screen reader dùng thao tác tăng/giảm (`adjustable`).
 */
export function MoodBattery({ value, onChange }: Props) {
  const width = useRef(0);
  const moved = useRef(false);
  const [preview, setPreview] = useState<number | null>(null);
  const selected = MOOD_ORDER.indexOf(value as (typeof MOOD_ORDER)[number]);
  const shown = preview ?? selected;
  const info = shown >= 0 ? MOODS[MOOD_ORDER[shown]] : null;

  const indexAt = (event: GestureResponderEvent) => Math.max(0, Math.min(MOOD_ORDER.length - 1,
    Math.floor((event.nativeEvent.locationX / Math.max(width.current, 1)) * MOOD_ORDER.length)));
  const grant = (event: GestureResponderEvent) => { moved.current = false; setPreview(indexAt(event)); tapFeedback(); };
  const move = (event: GestureResponderEvent) => {
    const index = indexAt(event);
    if (index !== preview) { moved.current = true; setPreview(index); tapFeedback(); }
  };
  const release = (event: GestureResponderEvent) => {
    const index = indexAt(event);
    setPreview(null);
    // Chạm (không kéo) vào mức đang chọn thì bỏ chọn.
    onChange(!moved.current && index === selected ? '' : MOOD_ORDER[index]);
  };
  const step = (delta: number) => {
    const next = selected < 0 ? (delta > 0 ? 0 : MOOD_ORDER.length - 1) : Math.max(0, Math.min(MOOD_ORDER.length - 1, selected + delta));
    tapFeedback(); onChange(MOOD_ORDER[next]);
  };

  return <View style={styles.wrap}>
    <View style={styles.head}>
      <AppText variant="eyebrow">CẢM XÚC HÔM NAY</AppText>
      <AppText style={styles.value}>{info ? info.label : 'Chưa chọn'}</AppText>
    </View>
    <View accessible accessibilityRole="adjustable" accessibilityLabel="Cảm xúc hôm nay"
      accessibilityValue={{ text: info ? info.label : 'Chưa chọn' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
      onLayout={(event: LayoutChangeEvent) => { width.current = event.nativeEvent.layout.width; }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={grant} onResponderMove={move} onResponderRelease={release}
      onResponderTerminate={() => setPreview(null)}
      style={styles.touch}>
      {/* Thanh cao 22 nhưng vùng chạm 44: phần đệm trong suốt nhận cử chỉ, thanh bên trong không nhận chạm. */}
      <View style={styles.battery} pointerEvents="none">
        {MOOD_ORDER.map((code, index) => <View key={code}
          style={[styles.cell, index <= shown && info && { backgroundColor: info.color }, index === shown && styles.current]} />)}
      </View>
    </View>
    <View style={styles.scale} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <AppText variant="caption">{MOODS['very-bad'].label}</AppText>
      <AppText variant="caption">{MOODS.happy.label}</AppText>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 0 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  value: { fontWeight: '800' },
  touch: { paddingVertical: 11 },
  battery: { flexDirection: 'row', gap: 3, padding: 2, height: 22, borderRadius: 11, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.surface },
  cell: { flex: 1, borderRadius: 6, backgroundColor: Palette.muted },
  current: { borderWidth: 1.5, borderColor: Palette.ink },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
});
