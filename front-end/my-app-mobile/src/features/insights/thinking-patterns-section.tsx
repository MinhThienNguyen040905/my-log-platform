import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, PaperCard } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import { getConsents, grantConsent, revokeConsent, type Consent } from '@/features/user/api';
import {
  THINKING_PATTERNS_CONSENT, hideThinkingPattern, listThinkingPatterns, refreshThinkingPatterns, sendPatternFeedback,
  startPatternPlan, type NotReallyReason, type ThinkingPattern,
} from './thinking-patterns';

const REASONS: { value: NotReallyReason; label: string }[] = [
  { value: 'NOT_LIKE_ME', label: 'Không giống mình' },
  { value: 'DONT_WANT_TO_SEE', label: 'Đúng nhưng không muốn xem' },
  { value: 'WRONG_QUOTE', label: 'Câu trích sai' },
];
const message = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

/**
 * "Điều mình nhận ra" (spec 06): thẻ kiểu suy nghĩ lặp lại. Tắt cho tới khi người dùng tự bật; mỗi thẻ hỏi người
 * dùng xác nhận thay vì khẳng định. `onPlanStarted` để màn cha tải lại mục tiêu và thói quen.
 */
export function ThinkingPatternsSection({ onPlanStarted }: { onPlanStarted: () => void }) {
  const [consents, setConsents] = useState<Consent[] | null>(null);
  const [patterns, setPatterns] = useState<ThinkingPattern[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'consent' | 'refresh' | null>(null);
  const consent = consents?.find((item) => item.type === THINKING_PATTERNS_CONSENT);
  const enabled = consent?.granted === true;
  const aiEnabled = consents?.find((item) => item.type === 'AI_PROCESSING')?.granted === true;

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await getConsents();
      setConsents(list);
      const on = list.some((item) => item.type === THINKING_PATTERNS_CONSENT && item.granted);
      setPatterns(on ? await listThinkingPatterns() : null);
    } catch (cause) { setError(message(cause, 'Chưa tải được phần này.')); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const setEnabled = async (granted: boolean) => {
    setBusy('consent'); setError(null);
    try {
      if (granted) await grantConsent(THINKING_PATTERNS_CONSENT, consent?.documentVersion ?? 'v1');
      else if (consent) await revokeConsent(consent);
      await load();
    } catch (cause) { setError(message(cause, granted ? 'Chưa bật được, bạn thử lại nhé.' : 'Chưa tắt được, bạn thử lại nhé.')); }
    finally { setBusy(null); }
  };
  const refresh = async () => {
    setBusy('refresh'); setError(null);
    try { setPatterns(await refreshThinkingPatterns()); }
    catch (cause) { setError(message(cause, 'Chưa làm mới được, bạn thử lại sau ít phút nhé.')); }
    finally { setBusy(null); }
  };

  return <View style={styles.section}>
    <View style={styles.header}>
      <AppText variant="title" accessibilityRole="header" style={styles.flex}>Điều mình nhận ra</AppText>
      {enabled ? <AppButton title={busy === 'refresh' ? 'Đang tính…' : 'Làm mới'} variant="secondary" style={styles.small}
        disabled={!!busy} onPress={() => void refresh()} /> : null}
    </View>
    <AppText variant="caption">Những kiểu suy nghĩ lặp lại trong nhật ký 30 ngày qua, kèm chính câu bạn đã viết. Đây không phải
      chẩn đoán: bạn là người quyết định điều gì đúng với mình.</AppText>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {!consents && !error ? <AppText variant="caption">Đang tải…</AppText> : null}

    {consents && !enabled ? <PaperCard style={styles.card}>
      <AppText variant="heading">Bật &quot;Nhận diện kiểu suy nghĩ&quot;?</AppText>
      <AppText>Khi bật, MyLog đọc các bài nhật ký đã lưu để tìm những kiểu suy nghĩ lặp lại, ví dụ &quot;đoán trước điều tệ
        nhất&quot;. Câu trích được mã hóa và chỉ hiện cho bạn. Đây không phải chẩn đoán, và bạn có thể tắt bất cứ lúc nào.</AppText>
      {!aiEnabled ? <AppText variant="caption">Tính năng này cũng cần quyền &quot;Phân tích bài viết&quot; trong Cài đặt.</AppText> : null}
      <AppButton title={busy === 'consent' ? 'Đang bật…' : 'Bật tính năng'} disabled={!!busy} onPress={() => void setEnabled(true)} />
    </PaperCard> : null}

    {enabled ? <>
      {patterns && !patterns.length ? <PaperCard style={styles.card}>
        <AppText variant="heading">Chưa thấy kiểu nào lặp lại đủ rõ</AppText>
        <AppText variant="caption">Một kiểu suy nghĩ chỉ hiện khi có ở ít nhất 3 bài, trong ít nhất 2 tuần khác nhau. Viết thêm vài
          tuần để MyLog nhận ra điều gì đó nhé.</AppText>
      </PaperCard> : null}
      {(patterns ?? []).map((pattern) => <PatternCard key={pattern.id} pattern={pattern} onChanged={() => void load()}
        onPlanStarted={onPlanStarted} />)}
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void setEnabled(false)} style={styles.link} hitSlop={8}>
        <Ionicons name="power" size={14} color={Palette.secondary} />
        <AppText variant="caption" style={[styles.underline, styles.flex]}>Tắt nhận diện kiểu suy nghĩ</AppText>
      </Pressable>
    </> : null}
  </View>;
}

function PatternCard({ pattern, onChanged, onPlanStarted }: { pattern: ThinkingPattern; onChanged: () => void; onPlanStarted: () => void }) {
  const [choosingReason, setChoosingReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = pattern.feedback === 'CONFIRMED';
  const run = async (operation: () => Promise<unknown>, fallback: string, after = onChanged) => {
    setBusy(true); setError(null);
    try { await operation(); after(); } catch (cause) { setError(message(cause, fallback)); } finally { setBusy(false); }
  };

  return <PaperCard style={styles.card}>
    <View style={styles.header}>
      <AppText variant="heading" style={styles.flex}>Có thể bạn hay &quot;{pattern.name}&quot;</AppText>
      {!pattern.contentReviewed ? <Chip label="Nội dung nháp"
        accessibilityLabel="Nội dung nháp: phần giải thích và các bước đang chờ người có chuyên môn duyệt" /> : null}
    </View>
    {pattern.quotes.length ? <View style={styles.quotes}>
      <AppText variant="eyebrow">Bạn đã viết</AppText>
      {pattern.quotes.map((quote) => <View key={`${quote.date}-${quote.text}`} style={styles.quote}>
        <AppText style={styles.italic}>“{quote.text}” <AppText variant="caption">({formatShortDay(quote.date)})</AppText></AppText>
      </View>)}
    </View> : null}
    <AppText>{pattern.narrative}</AppText>
    <AppText variant="caption">{pattern.entryCount} bài · {pattern.weekCount} tuần · {formatShortDay(pattern.from)} – {formatShortDay(pattern.to)}</AppText>

    {!confirmed && !choosingReason ? <View style={styles.row}>
      <AppButton title="Đúng vậy" disabled={busy} style={styles.small}
        onPress={() => void run(() => sendPatternFeedback(pattern.id, 'CONFIRMED'), 'Chưa gửi được, bạn thử lại nhé.')} />
      <AppButton title="Không hẳn" variant="secondary" disabled={busy} style={styles.small} onPress={() => setChoosingReason(true)} />
      <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} style={styles.link}
        onPress={() => void run(() => hideThinkingPattern(pattern.id), 'Chưa ẩn được, bạn thử lại nhé.')}>
        <Ionicons name="eye-off-outline" size={14} color={Palette.ink} /><AppText variant="caption" style={styles.underline}>Ẩn kiểu này</AppText>
      </Pressable>
    </View> : null}

    {choosingReason ? <View style={styles.reasons} accessibilityRole="radiogroup" accessibilityLabel="Bạn thấy điều gì chưa đúng?">
      <AppText variant="caption">Bạn thấy điều gì chưa đúng? (không bắt buộc)</AppText>
      <View style={styles.wrap}>
        {REASONS.map((reason) => <Chip key={reason.value} label={reason.label} role="button" disabled={busy}
          onPress={() => void run(() => sendPatternFeedback(pattern.id, 'NOT_REALLY', reason.value), 'Chưa gửi được, bạn thử lại nhé.')} />)}
        <Chip label="Bỏ qua" role="button" disabled={busy}
          onPress={() => void run(() => sendPatternFeedback(pattern.id, 'NOT_REALLY'), 'Chưa gửi được, bạn thử lại nhé.')} />
      </View>
    </View> : null}

    {confirmed ? <View style={styles.steps}>
      <AppText variant="heading">Thử từng bước trong 3 tuần</AppText>
      {pattern.steps.map((step, index) => <AppText key={step}><AppText style={styles.bold}>Tuần {index + 1}:</AppText> {step}</AppText>)}
      {pattern.planGoalId
        ? <AppText variant="caption" style={styles.bold}>Kế hoạch đang chạy trong mục Mục tiêu & thói quen.</AppText>
        : <AppButton title={busy ? 'Đang tạo…' : 'Bắt đầu kế hoạch 3 tuần'} disabled={busy}
          onPress={() => void run(() => startPatternPlan(pattern.id), 'Chưa tạo được kế hoạch, bạn thử lại nhé.',
            () => { onChanged(); onPlanStarted(); })} />}
    </View> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
  </PaperCard>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  card: { gap: Spacing.two, marginRight: 4 },
  quotes: { gap: Spacing.one },
  quote: { borderWidth: 1.5, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface,
    paddingHorizontal: Spacing.two + 4, paddingVertical: Spacing.two },
  italic: { fontStyle: 'italic' },
  bold: { fontWeight: '800' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  reasons: { gap: Spacing.two },
  steps: { gap: Spacing.two, borderWidth: 1.5, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface,
    padding: Spacing.three },
  link: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  // Android đo chữ trong hàng có `gap` hẹp hơn thực tế và cắt mất từ cuối: dùng margin thay cho gap, không cho chữ co.
  underline: { textDecorationLine: 'underline', flexShrink: 0, marginLeft: 4, paddingRight: 2 },
  error: { color: Palette.danger },
});
