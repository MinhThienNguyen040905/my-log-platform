import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeOutDown } from 'react-native-reanimated';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { AppButton, AppText, Chip, PaperCard } from '@/components/ui';
import { Pin, Palette, Spacing } from '@/constants/theme';
import { getConsents, grantConsent, revokeConsent, type Consent } from '@/features/user/api';
import { PatternSheet } from './pattern-sheet';
import {
  JOURNEY_CONSENT_VERSION, THINKING_PATTERNS_CONSENT, hideThinkingPattern, listThinkingPatterns, patternBasis, patternTitle,
  refreshThinkingPatterns, sendPatternFeedback, type PatternList, type ThinkingPattern,
} from './thinking-patterns';
import { useTheme } from '@/providers/ThemeProvider';

const TILT = ['-1.2deg', '0.8deg', '-0.6deg'];
/** Máy chủ không đưa thẻ đã ẩn trở lại được, nên chỉ báo ẩn khi hết thời gian hoàn tác. */
const UNDO_MS = 6000;

/**
 * "AI nhận định về bạn" (spec 06, 15, UC-15): thẻ "Điều mình nhận ra" thành note ghim. Tắt cho tới khi người dùng tự bật;
 * người đã đồng ý bản cũ được hỏi lại một lần. `onPlanStarted` để màn cha tải lại mục tiêu và thói quen.
 */
export function PatternNotes({ onPlanStarted }: { onPlanStarted: () => void }) {
  const theme = useTheme();
  const [consents, setConsents] = useState<Consent[] | null>(null);
  const [patterns, setPatterns] = useState<PatternList | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'consent' | 'refresh' | 'confirm' | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [undoable, setUndoable] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ id: string; askReason: boolean } | null>(null);
  const pending = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const consent = consents?.find((item) => item.type === THINKING_PATTERNS_CONSENT);
  const enabled = consent?.granted === true;
  const aiEnabled = consents?.find((item) => item.type === 'AI_PROCESSING')?.granted === true;

  const load = useCallback(async () => {
    try {
      const list = await getConsents();
      const on = list.some((item) => item.type === THINKING_PATTERNS_CONSENT && item.granted);
      const cards = on ? await listThinkingPatterns() : null;
      setConsents(list); setPatterns(cards); setLoadFailed(false);
    } catch { setLoadFailed(true); }
  }, []);
  const commit = useCallback(() => {
    const removal = pending.current;
    if (!removal) return;
    clearTimeout(removal.timer);
    pending.current = null;
    setUndoable(null);
    hideThinkingPattern(removal.id).catch(() => {
      setRemoved((ids) => ids.filter((id) => id !== removal.id));
      setError('Chưa gỡ được note, bạn thử lại nhé.');
    });
  }, []);
  // Rời tab hoặc đưa app xuống nền thì chốt việc gỡ, không âm thầm bỏ lựa chọn của người dùng.
  useFocusEffect(useCallback(() => {
    void load();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'background') commit(); });
    return () => { subscription.remove(); commit(); };
  }, [load, commit]));

  const takeDown = (id: string) => {
    commit();
    setError(null); setOpened(null);
    setRemoved((ids) => [...ids, id]);
    setUndoable(id);
    pending.current = { id, timer: setTimeout(commit, UNDO_MS) };
  };
  const undo = () => {
    const removal = pending.current;
    if (!removal) return;
    clearTimeout(removal.timer);
    pending.current = null;
    setUndoable(null);
    setRemoved((ids) => ids.filter((id) => id !== removal.id));
  };
  const run = async (kind: 'consent' | 'refresh' | 'confirm', operation: () => Promise<unknown>, fallback: string) => {
    setBusy(kind); setError(null);
    try { await operation(); } catch { setError(fallback); }
    finally { setBusy(null); }
  };
  const setEnabled = (granted: boolean) => void run('consent', async () => {
    if (granted) await grantConsent(THINKING_PATTERNS_CONSENT, JOURNEY_CONSENT_VERSION);
    else if (consent) { commit(); await revokeConsent(consent); }
    await load();
  }, granted ? 'Chưa bật được, bạn thử lại nhé.' : 'Chưa tắt được, bạn thử lại nhé.');
  const refresh = () => void run('refresh', async () => setPatterns(await refreshThinkingPatterns()),
    'Chưa làm mới được, bạn thử lại sau ít phút nhé.');
  const confirm = (id: string) => void run('confirm', async () => {
    await sendPatternFeedback(id, 'CONFIRMED');
    await load();
    setOpened({ id, askReason: false });
  }, 'Chưa gửi được, bạn thử lại nhé.');

  const items = patterns?.items ?? [];
  const notes = items.filter((item) => !removed.includes(item.id));
  const open = notes.find((note) => note.id === opened?.id);
  const paper = (note: ThinkingPattern) => theme.notes[items.indexOf(note) % theme.notes.length];

  return <View style={styles.section}>
    <View style={styles.header}>
      <AppText variant="hand" accessibilityRole="header" style={styles.flex}>AI nhận định về bạn</AppText>
      {enabled ? <AppButton title={busy === 'refresh' ? 'Đang tính…' : 'Làm mới'} variant="secondary" style={styles.small}
        disabled={!!busy} onPress={refresh} /> : null}
    </View>
    {notes.length ? <AppText variant="caption">Bấm vào ghim để gỡ note xuống.</AppText> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {loadFailed ? <View style={styles.start}>
      <AppText accessibilityRole="alert">Chưa tải được phần này.</AppText>
      <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={() => void load()} />
    </View> : !consents ? <AppText variant="caption">Đang tải…</AppText> : null}

    {consents && !enabled ? <PaperCard style={styles.card}>
      <AppText variant="hand">Bật &quot;Điều mình nhận ra về bạn&quot;?</AppText>
      <AppText>Khi bật, AI đọc các bài nhật ký đã lưu để tìm chủ đề bạn hay nhắc, cảm xúc đi kèm từng chủ đề và những kiểu suy
        nghĩ lặp lại, ví dụ &quot;đoán trước điều tệ nhất&quot;. Tên chủ đề và câu trích được mã hóa, chỉ hiện cho bạn. Đây
        không phải chẩn đoán, và bạn có thể tắt bất cứ lúc nào; khi tắt, dữ liệu chủ đề đã trích sẽ bị xóa.</AppText>
      {!aiEnabled ? <AppText variant="caption">Tính năng này cũng cần quyền &quot;Phân tích bài viết&quot; trong Cài đặt.</AppText> : null}
      <AppButton title={busy === 'consent' ? 'Đang bật…' : 'Bật tính năng'} disabled={!!busy} onPress={() => setEnabled(true)} />
    </PaperCard> : null}

    {enabled ? <>
      {patterns && !notes.length && !undoable ? <PaperCard style={styles.card}>
        <AppText variant="hand">Chưa thấy điều gì lặp lại đủ rõ</AppText>
        <AppText variant="caption">Một note chỉ hiện khi điều đó lặp lại ở nhiều bài trong vài tuần (kiểu suy nghĩ: ít nhất 3 bài
          trong 2 tuần; chủ đề: ít nhất 4 bài trải 3 tuần). Bài mới được đọc mỗi đêm, nên note có thể hiện sau một đêm.</AppText>
      </PaperCard> : null}
      {items.map((item) => item.id === undoable
        ? <View key={`${item.id}-undo`} style={styles.undo} accessibilityLiveRegion="polite">
          <AppText style={styles.flex}>Đã gỡ note “{item.name}”.</AppText>
          <Pressable accessibilityRole="button" onPress={undo} style={styles.link}><AppText style={styles.linkText}>Hoàn tác</AppText></Pressable>
        </View>
        : removed.includes(item.id) ? null
        : <Animated.View key={item.id} exiting={FadeOutDown.duration(300)}>
          <Note note={item} paper={paper(item)} tilt={TILT[items.indexOf(item) % TILT.length]} busy={!!busy}
            onTakeDown={() => takeDown(item.id)} onConfirm={() => confirm(item.id)}
            onOpen={(askReason) => setOpened({ id: item.id, askReason })} />
        </Animated.View>)}
      {notes.length ? <AppText variant="caption">Rút ra từ nhật ký gần đây của bạn, có thể chưa đúng và không phải chẩn đoán.</AppText> : null}
      {patterns?.consentScope === 'THINKING_ONLY' ? <PaperCard style={styles.card}>
        <AppText variant="heading">MyLog có thể nhận ra thêm vài điều</AppText>
        <AppText>Bạn đang bật bản cũ, chỉ tìm kiểu suy nghĩ. Bản mới để AI đọc thêm chủ đề bạn hay nhắc và cảm xúc đi kèm, để
          chỉ ra chuyện hay làm bạn nặng lòng, điều giúp bạn thấy tốt hơn, hay điều tốt lâu rồi không thấy nhắc. Tên chủ đề và
          câu trích được mã hóa; tắt là xóa. Không đồng ý thì MyLog vẫn chỉ tìm kiểu suy nghĩ như trước.</AppText>
        <AppButton title={busy === 'consent' ? 'Đang bật…' : 'Đồng ý bản mới'} disabled={!!busy} onPress={() => setEnabled(true)} />
      </PaperCard> : null}
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => setEnabled(false)} style={styles.off}>
        <AppText variant="caption" style={styles.underline}>Tắt &quot;Điều mình nhận ra về bạn&quot;</AppText>
      </Pressable>
    </> : null}

    {open ? <PatternSheet key={open.id} pattern={open} askReason={opened?.askReason === true} onClose={() => setOpened(null)}
      onChanged={load} onHide={() => takeDown(open.id)} onPlanStarted={onPlanStarted} /> : null}
  </View>;
}

function Note({ note, paper, tilt, busy, onTakeDown, onConfirm, onOpen }: {
  note: ThinkingPattern; paper: string; tilt: string; busy: boolean;
  onTakeDown: () => void; onConfirm: () => void; onOpen: (askReason: boolean) => void;
}) {
  return <View style={[styles.note, { backgroundColor: paper, transform: [{ rotate: tilt }] }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Gỡ note ${note.name}`} onPress={onTakeDown} hitSlop={4}
      style={({ pressed }) => [styles.pin, pressed && styles.pinPressed]}><PushPin /></Pressable>
    <AppText variant="hand">{patternTitle(note)}</AppText>
    {note.topicLabel ? <Chip label={`Chủ đề: ${note.topicLabel}`} /> : null}
    <AppText>{note.narrative}</AppText>
    <AppText variant="caption">{patternBasis(note)}</AppText>
    <View style={styles.actions}>
      {note.feedback === 'CONFIRMED'
        ? <AppButton title="Xem kế hoạch 3 tuần" style={styles.small} onPress={() => onOpen(false)} />
        : <>
          <AppButton title="Đúng vậy" variant="secondary" style={styles.small} disabled={busy} onPress={onConfirm} />
          <AppButton title="Không hẳn" variant="secondary" style={styles.small} disabled={busy} onPress={() => onOpen(true)} />
        </>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Xem câu bạn đã viết: ${note.name}`} onPress={() => onOpen(false)} style={styles.link}>
      <AppText style={styles.linkText}>Xem câu bạn đã viết</AppText>
      <Ionicons name="chevron-forward" size={16} color={Palette.ink} />
    </Pressable>
  </View>;
}

function PushPin() {
  const line = { stroke: Palette.ink, strokeWidth: 2.5 };
  return <Svg width={34} height={43} viewBox="0 0 40 50">
    <Path d="M20 27 17 47" {...line} strokeWidth={3} strokeLinecap="round" />
    <Ellipse cx="21" cy="25" rx="13" ry="6" fill={Pin.shade} {...line} />
    <Path d="M14 24 16 11H27L28 24Z" fill={Pin.head} {...line} />
    <Ellipse cx="21.5" cy="10" rx="10" ry="6" fill={Pin.head} {...line} />
  </Svg>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  start: { alignItems: 'flex-start', gap: Spacing.two },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  card: { marginRight: 4 },
  note: { gap: Spacing.two, marginTop: Spacing.four, marginRight: 4, paddingHorizontal: Spacing.three, paddingTop: Spacing.four + 4,
    paddingBottom: Spacing.two, borderWidth: 2, borderColor: Palette.ink, borderRadius: 4,
    shadowColor: Palette.ink, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
  pin: { position: 'absolute', top: -24, left: '50%', width: 48, height: 48, marginLeft: -24, alignItems: 'center', justifyContent: 'center' },
  pinPressed: { transform: [{ translateY: -5 }, { rotate: '12deg' }] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
  undo: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.surface },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, gap: 2 },
  linkText: { flexShrink: 0, fontWeight: '700', textDecorationLine: 'underline' },
  off: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  underline: { textDecorationLine: 'underline' },
  error: { color: Palette.danger },
});
