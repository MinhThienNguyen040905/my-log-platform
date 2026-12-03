import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Chip } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { MascotView } from './mascot-view';
import { DEFAULT_MASCOT, MASCOT_IDS, MASCOT_MOODS, MASCOT_NAMES, MOOD_WORDS, toMascotChoice, toMascotExpression,
  type MascotChoice, type MascotMood } from './mascots';

type Props = { value: string | null | undefined; onChange: (choice: MascotChoice) => Promise<void> };

/** Chọn linh vật (lưu ngay vào hồ sơ) và xem thử các biểu cảm, giống `MascotPicker` của web. */
export function MascotPicker({ value, onChange }: Props) {
  const saved = toMascotChoice(value);
  const [pending, setPending] = useState<MascotChoice | null>(null);
  const [previewMood, setPreviewMood] = useState<MascotMood>('happy');
  const [error, setError] = useState<string | null>(null);
  const current = pending ?? saved;
  const preview = current === 'off' ? DEFAULT_MASCOT : current;

  const choose = async (choice: MascotChoice) => {
    if (choice === saved || pending) return;
    setPending(choice); setError(null);
    try { await onChange(choice); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa lưu được linh vật.'); }
    finally { setPending(null); }
  };
  const nextMood = () => setPreviewMood((mood) =>
    MASCOT_MOODS[(MASCOT_MOODS.indexOf(mood as (typeof MASCOT_MOODS)[number]) + 1) % MASCOT_MOODS.length]);

  return <View style={styles.wrap}>
    <AppText variant="heading">Linh vật đại diện</AppText>
    <AppText variant="caption">Linh vật xuất hiện ở Tổng quan và Góc thấu hiểu, mang cảm xúc bạn chọn nhiều nhất trong 7 ngày qua. Lựa chọn được lưu ngay.</AppText>
    <View style={[styles.preview, current === 'off' && styles.dim]}>
      <MascotView id={preview} mood={toMascotExpression(previewMood, false)} size={110}
        label={`Linh vật ${MASCOT_NAMES[preview]} đang ${MOOD_WORDS[previewMood]}`} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Thử biểu cảm: ${MOOD_WORDS[previewMood]}`}
        disabled={current === 'off'} onPress={nextMood} style={styles.try} hitSlop={6}>
        <Ionicons name="shuffle" size={16} color={Palette.ink} />
        <AppText style={styles.tryText}>Thử biểu cảm: {MOOD_WORDS[previewMood]}</AppText>
      </Pressable>
    </View>
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Linh vật đại diện">
      {MASCOT_IDS.map((id) => <Chip key={id} label={MASCOT_NAMES[id]} selected={current === id} disabled={pending !== null}
        onPress={() => void choose(id)} />)}
      <Chip label="Ẩn linh vật" selected={current === 'off'} disabled={pending !== null} onPress={() => void choose('off')} />
    </View>
    {error ? <AppText variant="caption" accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  preview: { alignItems: 'center', gap: Spacing.one },
  dim: { opacity: 0.4 },
  try: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
  tryText: { fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  error: { color: Palette.danger },
});
