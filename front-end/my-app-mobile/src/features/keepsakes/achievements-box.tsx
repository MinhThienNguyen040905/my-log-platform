import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, Sheet, TextField } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatFullDate } from '@/lib/date';
import { ACHIEVEMENTS, announcement } from './achievements';
import { getMotivation, motivationError, saveMotivation, type Achievements, type Motivation } from './api';

/** Ngăn Thành tựu (UC-33). Chỉ hiện điều đã đạt, không gợi ý còn thiếu gì. */
export function AchievementsBox({ data, failed, onRetry }: { data: Achievements | null; failed: boolean; onRetry: () => void }) {
  const earned = data?.earned.filter((item) => item.code in ACHIEVEMENTS) ?? [];
  const news = data ? announcement(data.newlyEarned, data.earned) : null;
  const summary = data?.summary;
  const facts = !summary ? [] : [
    summary.firstEntryOn && `Bài đầu tiên: ${formatFullDate(summary.firstEntryOn)}.`,
    summary.writingDays > 0 && `${summary.writingDays} ngày bạn đã viết.`,
    summary.habitCompletions > 0 && `${summary.habitCompletions} lần hoàn thành thói quen.`,
    summary.wins > 0 && `${summary.wins} tiến bộ nhỏ đã ghi.`,
  ].filter((fact): fact is string => !!fact);
  return <View style={styles.stack}>
    <View accessibilityLiveRegion="polite">{news ? <View style={styles.news}><AppText style={styles.bold}>{news}</AppText></View> : null}</View>
    {failed ? <View style={styles.start}>
      <AppText accessibilityRole="alert">Chưa tải được phần này.</AppText>
      <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={onRetry} />
    </View> : !data ? <AppText variant="caption">Đang tải…</AppText> : null}
    {data && !earned.length ? <AppText>Chào bạn. Những gì bạn làm được sẽ được ghi lại ở đây.</AppText> : null}
    {earned.map((item) => <View key={item.code} style={styles.item} accessible>
      <View style={styles.medal}><Ionicons name="medal-outline" size={26} color={Palette.ink} /></View>
      <View style={styles.flex}>
        <AppText style={styles.bold}>{ACHIEVEMENTS[item.code].name}</AppText>
        <AppText>{ACHIEVEMENTS[item.code].text}</AppText>
        <AppText variant="caption">{formatFullDate(item.earnedOn)}</AppText>
      </View>
    </View>)}
    <PaperCard style={styles.card}>
      <AppText variant="hand" accessibilityRole="header">Nhìn lại động lực</AppText>
      <MotivationNote />
      {facts.map((fact) => <AppText key={fact}>{fact}</AppText>)}
    </PaperCard>
  </View>;
}

/** "Vì sao mình bắt đầu", do người dùng tự viết. Lưu chữ rỗng là xóa câu. */
function MotivationNote() {
  const [motivation, setMotivation] = useState<Motivation | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setMotivation(await getMotivation()); setLoadFailed(false); } catch { setLoadFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const save = async () => {
    if (!motivation) return;
    setBusy(true); setError(null);
    try { setMotivation(await saveMotivation(draft, motivation.version)); setDraft(''); setOpen(false); }
    // Giữ chữ đang viết; lần lưu sau dùng phiên bản mới nhất.
    catch (cause) { setError(motivationError(cause)); await load(); }
    finally { setBusy(false); }
  };
  if (!motivation) return loadFailed ? <View style={styles.start}>
    <AppText accessibilityRole="alert">Chưa tải được câu của bạn.</AppText>
    <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={() => void load()} />
  </View> : <AppText variant="caption">Đang tải…</AppText>;
  return <View style={styles.start}>
    <AppText style={styles.bold}>Vì sao mình bắt đầu</AppText>
    {motivation.text ? <AppText variant="hand" style={styles.why}>{motivation.text}</AppText>
      : <AppText variant="caption">Bạn có thể viết một câu để nhắc mình.</AppText>}
    <AppButton title={draft ? 'Viết tiếp' : motivation.text ? 'Sửa câu này' : 'Viết một câu'} variant="secondary" style={styles.small}
      onPress={() => { setError(null); if (!draft) setDraft(motivation.text ?? ''); setOpen(true); }} />
    {open ? <Sheet visible title="Vì sao mình bắt đầu" onClose={() => { if (draft === (motivation.text ?? '')) setDraft(''); setOpen(false); }}>
      <TextField label="Câu của bạn" value={draft} onChangeText={(text) => { if (!busy) setDraft(text); }} maxLength={500} multiline style={styles.input} />
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
      <AppButton title="Lưu" loading={busy} onPress={() => void save()} />
      <AppButton title="Hủy" variant="secondary" disabled={busy} onPress={() => { setDraft(''); setOpen(false); }} />
    </Sheet> : null}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  start: { alignItems: 'flex-start', gap: Spacing.two },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  news: { padding: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.accent },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderWidth: 2, borderColor: Palette.ink,
    borderRadius: Radius.control, backgroundColor: Palette.surface },
  medal: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Palette.ink, borderRadius: 24,
    backgroundColor: Palette.accent },
  card: { marginRight: 4 },
  why: { fontSize: 21, lineHeight: 31 },
  input: { minHeight: 110, maxHeight: 220, textAlignVertical: 'top' },
});
