import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { getMascotMood, type MascotMoodSummary } from './api';
import { MascotView } from './mascot-view';
import { MASCOT_NAMES, MOOD_WORDS, mascotMessage, toMascotChoice, toMascotExpression, toMascotMood } from './mascots';

type Props = { mascot: string | null | undefined };

/**
 * Linh vật đã chọn (ẩn khi hồ sơ chọn `off`) với bong bóng lời thoại trên kệ sách, nói số liệu 7 ngày theo `GET /insights/mascot`.
 */
export function MascotPanel({ mascot }: Props) {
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
  const expression = data ? toMascotExpression(mood, calm) : 'normal';

  return <View style={styles.shelf}>
    <View style={styles.bubble}>
      {error ? <Pressable accessibilityRole="button" onPress={load} hitSlop={8}>
        <AppText variant="caption" accessibilityRole="alert">Chưa tải được dữ liệu. <AppText variant="caption" style={styles.link}>Thử lại</AppText></AppText>
      </Pressable> : !data ? <AppText variant="caption">Đang tải…</AppText> : <>
        {data.mood ? <AppText style={styles.bold}>7 ngày qua bạn chọn nhiều nhất “{MOOD_WORDS[mood]}” ({data.moodCount}/{data.entryCount} bài).</AppText> : null}
        <AppText style={styles.speech}>{mascotMessage(mood, calm, name)}</AppText>
        {calm || mood === 'very-bad' ? <Pressable accessibilityRole="link" style={styles.write} onPress={() => router.push('/journal-editor')}>
          <AppText style={[styles.speech, styles.link]}>Mở trang viết, có công cụ dịu</AppText>
        </Pressable> : null}
      </>}
    </View>
    <MascotView id={choice} mood={expression} size={88} label={`Linh vật ${name} đang ${MOOD_WORDS[data ? mood : 'idle']}`} />
  </View>;
}

const styles = StyleSheet.create({
  shelf: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  bubble: { flex: 1, gap: Spacing.one, padding: Spacing.two + 4, marginBottom: Spacing.three, borderWidth: 2, borderColor: Palette.ink,
    borderRadius: Radius.control, borderBottomRightRadius: 2, backgroundColor: Palette.surface },
  speech: { fontSize: 14, lineHeight: 21 },
  bold: { fontSize: 14, lineHeight: 21, fontWeight: '700' },
  write: { minHeight: 44, justifyContent: 'center' },
  link: { fontWeight: '800', textDecorationLine: 'underline', color: Palette.ink },
});
