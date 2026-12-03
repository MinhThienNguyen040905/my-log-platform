import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { emotionInfo } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { getDashboard } from '@/features/overview/api';
import { getMascotMood, type MascotMoodSummary } from './api';
import { MascotView } from './mascot-view';
import { MASCOT_NAMES, MOOD_WORDS, mascotMessage, toMascotChoice, toMascotExpression, toMascotMood,
  type MascotExpression } from './mascots';

type Tone = { code: string; count: number };
type Props = {
  mascot: string | null | undefined;
  /** overview: số liệu của người dùng; insight: điều AI nhận ra trong lời viết (spec UC-15 mục 7). */
  variant: 'overview' | 'insight';
  /** Chuỗi ngày viết hiện tại (tab Tổng quan, từ dashboard). */
  streak?: number;
};

/** Sắc thái AI → biểu cảm linh vật; quy tắc `calm` vẫn áp dụng. */
const TONE_EXPRESSION: Record<string, MascotExpression> = {
  JOY: 'happy', HOPE: 'happy', CALM: 'normal', SADNESS: 'sad', FEAR: 'sad', ANXIETY: 'sad', ANGER: 'angry',
};

/** Câu trung tính về điều AI nhận ra; tuần `calm` vẫn dùng câu này (không vui đùa), chỉ biểu cảm được giữ dịu. */
function insightMessage(name: string, tones: Tone[]): string {
  if (!tones.length) {
    return `${name} chưa có gì để kể: chưa có bài nào được phân tích trong 30 ngày qua. Khi bạn bật quyền Xử lý bằng AI, MyLog sẽ nhận ra sắc thái trong lời viết.`;
  }
  return `${name} thấy lời viết gần đây của bạn mang nhiều sắc thái “${emotionInfo(tones[0].code).label.toLowerCase()}”. Đây là điều MyLog nhận ra từ chữ viết, có thể khác cảm xúc bạn chọn — chỉ để bạn tự nhìn lại, không phải chẩn đoán.`;
}

/**
 * Linh vật đã chọn (ẩn khi hồ sơ chọn `off`). Biểu cảm theo `GET /insights/mascot`; lời nhắn khác nhau theo tab.
 */
export function MascotPanel({ mascot, variant, streak }: Props) {
  const choice = toMascotChoice(mascot);
  const [data, setData] = useState<MascotMoodSummary | null>(null);
  const [tones, setTones] = useState<Tone[] | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    if (choice === 'off') return;
    setError(false);
    void getMascotMood().then(setData).catch(() => setError(true));
    if (variant === 'insight') {
      void getDashboard('30d').then((value) => setTones(value.topEmotions.filter((item) => item.count > 0))).catch(() => setError(true));
    }
  }, [choice, variant]);
  useFocusEffect(load);
  if (choice === 'off') return null;

  const mood = toMascotMood(data?.mood);
  const calm = data?.calm === true;
  const name = MASCOT_NAMES[choice];
  const ready = !!data && (variant === 'overview' || tones !== null);
  const toneExpression = tones?.length ? TONE_EXPRESSION[tones[0].code] ?? 'normal' : 'normal';
  const expression = !ready ? 'normal'
    : variant === 'insight' ? (calm && toneExpression === 'angry' ? 'normal' : toneExpression)
    : toMascotExpression(mood, calm);

  return <View style={styles.card}>
    <MascotView id={choice} mood={expression} size={120}
      label={`Linh vật ${name}${variant === 'overview' ? ` đang ${MOOD_WORDS[data ? mood : 'idle']}` : ''}`} />
    <View style={styles.text}>
      <AppText variant="heading" style={styles.center}>
        {variant === 'overview' ? `${name} cùng bạn nhìn lại 7 ngày` : `${name} kể điều MyLog nhận ra`}</AppText>
      {error ? <Pressable accessibilityRole="button" onPress={load}>
        <AppText variant="caption" accessibilityRole="alert">Chưa tải được dữ liệu. <AppText variant="caption" style={styles.link}>Thử lại</AppText></AppText>
      </Pressable> : null}
      {!ready && !error ? <AppText variant="caption">Đang tải…</AppText> : null}
      {ready && variant === 'overview' ? <>
        <AppText variant="caption" style={styles.facts}>
          {`7 ngày qua: ${data!.entryCount} bài`}{data!.mood ? ` · bạn chọn nhiều nhất “${MOOD_WORDS[mood]}” (${data!.moodCount} bài)` : ''}
          {streak ? ` · chuỗi ${streak} ngày viết` : ''}
        </AppText>
        <AppText style={styles.center}>{mascotMessage(mood, calm, name)}</AppText>
      </> : null}
      {ready && variant === 'insight' ? <>
        {tones!.length ? <AppText variant="caption" style={styles.facts}>
          Sắc thái nổi bật trong lời viết 30 ngày: {tones!.slice(0, 3).map((tone) => emotionInfo(tone.code).label).join(', ')}
        </AppText> : null}
        <AppText style={styles.center}>{insightMessage(name, tones!)}</AppText>
      </> : null}
      {ready && variant === 'overview' && (calm || mood === 'very-bad') ? <Pressable accessibilityRole="link" onPress={() => router.push('/journal-editor')}>
        <AppText style={styles.link}>Mở trang viết →</AppText>
      </Pressable> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.surface, borderStyle: 'dashed' },
  text: { alignItems: 'center', gap: Spacing.one, maxWidth: 360 },
  center: { textAlign: 'center' },
  facts: { color: Palette.ink, fontWeight: '700', textAlign: 'center' },
  link: { fontWeight: '800', textDecorationLine: 'underline', color: Palette.ink },
});
