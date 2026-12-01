import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { getMascotMood, type MascotMoodSummary } from './api';
import { MascotView } from './mascot-view';
import { MASCOT_NAMES, MOOD_WORDS, mascotMessage, toMascotChoice, toMascotExpression, toMascotMood } from './mascots';

/**
 * Linh vật đã chọn mang tâm trạng chọn nhiều nhất 7 ngày qua, kèm lời nhắn ngắn (giống `MascotPanel` của web).
 * Không hiện gì khi hồ sơ chọn `off`.
 */
export function MascotPanel({ mascot }: { mascot: string | null | undefined }) {
  const choice = toMascotChoice(mascot);
  const [data, setData] = useState<MascotMoodSummary | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    if (choice === 'off') return;
    setError(false);
    void getMascotMood().then(setData).catch(() => setError(true));
  }, [choice]);
  useFocusEffect(load);
  if (choice === 'off') return null;

  const mood = toMascotMood(data?.mood);
  const calm = data?.calm === true;
  const name = MASCOT_NAMES[choice];
  return <View style={styles.card}>
    <MascotView id={choice} mood={toMascotExpression(data ? mood : 'idle', calm)} size={132}
      label={`Linh vật ${name} đang ${MOOD_WORDS[data ? mood : 'idle']}`} />
    <View style={styles.text}>
      <AppText variant="heading">{name} cùng bạn nhìn lại 7 ngày</AppText>
      {error ? <Pressable accessibilityRole="button" onPress={load}>
        <AppText variant="caption" accessibilityRole="alert">Chưa tải được cảm xúc 7 ngày qua. <AppText variant="caption" style={styles.link}>Thử lại</AppText></AppText>
      </Pressable> : null}
      {!data && !error ? <AppText variant="caption">Đang tải…</AppText> : null}
      {data ? <>
        <AppText variant="caption" style={styles.summary}>
          {data.mood ? `7 ngày qua bạn thường thấy: ${MOOD_WORDS[mood]} · ${data.moodCount}/${data.entryCount} bài` : 'Chưa có bài nào chọn cảm xúc trong 7 ngày qua.'}
        </AppText>
        <AppText>{mascotMessage(mood, calm, name)}</AppText>
        {calm || mood === 'very-bad' ? <Pressable accessibilityRole="link" onPress={() => router.push('/journal-editor')}>
          <AppText style={styles.link}>Mở trang viết →</AppText>
        </Pressable> : null}
      </> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.surface, borderStyle: 'dashed' },
  text: { alignItems: 'center', gap: Spacing.one, maxWidth: 360 },
  summary: { color: Palette.ink, fontWeight: '700', textAlign: 'center' },
  link: { fontWeight: '800', textDecorationLine: 'underline', color: Palette.ink },
});
