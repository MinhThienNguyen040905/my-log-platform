import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { formatShortDay } from '@/lib/date';
import {
  patternBasis, patternTitle, sendPatternFeedback, startPatternPlan, type NotReallyReason, type PatternProgress, type ThinkingPattern,
} from './thinking-patterns';

const REASONS: { value: NotReallyReason; label: string }[] = [
  { value: 'NOT_LIKE_ME', label: 'Không giống mình' },
  { value: 'DONT_WANT_TO_SEE', label: 'Đúng nhưng không muốn xem' },
  { value: 'WRONG_QUOTE', label: 'Câu trích sai' },
];
const VERDICTS = { TOT_LEN: 'Nhẹ hơn', CHUA_DOI: 'Chưa đổi nhiều', CHUA_DU: 'Chờ thêm bài' } as const;

/** Phần sau của một note: câu người dùng đã viết, phản hồi, kế hoạch 3 tuần và theo dõi. */
export function PatternSheet({ pattern, askReason, onClose, onChanged, onHide, onPlanStarted }: {
  pattern: ThinkingPattern; askReason: boolean; onClose: () => void;
  /** Tải lại danh sách sau khi phản hồi hoặc tạo kế hoạch. */
  onChanged: () => Promise<void>; onHide: () => void; onPlanStarted: () => void;
}) {
  const [choosingReason, setChoosingReason] = useState(askReason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (operation: () => Promise<unknown>, fallback: string) => {
    setBusy(true); setError(null);
    try { await operation(); } catch { setError(fallback); } finally { setBusy(false); }
  };
  const confirm = () => void run(async () => { await sendPatternFeedback(pattern.id, 'CONFIRMED'); await onChanged(); },
    'Chưa gửi được, bạn thử lại nhé.');
  const notReally = (reason?: NotReallyReason) => void run(async () => {
    await sendPatternFeedback(pattern.id, 'NOT_REALLY', reason); await onChanged(); onClose();
  }, 'Chưa gửi được, bạn thử lại nhé.');
  const start = () => void run(async () => { await startPatternPlan(pattern.id); onPlanStarted(); await onChanged(); },
    'Chưa tạo được kế hoạch, bạn thử lại nhé.');

  return <Sheet visible title={patternTitle(pattern)} onClose={onClose}>
    {pattern.topicLabel ? <Chip label={`Chủ đề: ${pattern.topicLabel}`} /> : null}
    <AppText style={styles.bold}>{pattern.narrative}</AppText>
    <AppText variant="caption">{patternBasis(pattern)}</AppText>
    {pattern.quotes.length ? <View style={styles.group}>
      <AppText variant="hand" accessibilityRole="header">Bạn đã viết</AppText>
      {pattern.quotes.map((quote) => <View key={`${quote.date}-${quote.text}`} style={styles.quote}>
        <AppText style={styles.italic}>“{quote.text}”</AppText>
        <AppText variant="caption">{formatShortDay(quote.date)}</AppText>
      </View>)}
    </View> : null}

    {pattern.feedback === 'CONFIRMED' ? <View style={styles.group}>
      <AppText variant="hand" accessibilityRole="header">Thử từng bước trong 3 tuần</AppText>
      {pattern.steps.map((step, index) => <AppText key={step}><AppText style={styles.bold}>Tuần {index + 1}:</AppText> {step}</AppText>)}
      {pattern.planGoalId ? <AppText style={styles.bold}>Kế hoạch đang chạy trong Mục tiêu của bạn.</AppText>
        : <AppButton title="Bắt đầu kế hoạch 3 tuần" loading={busy} onPress={start} />}
    </View> : choosingReason ? <View style={styles.group}>
      <AppText variant="hand" accessibilityRole="header">Bạn thấy điều gì chưa đúng?</AppText>
      <AppText variant="caption">Không bắt buộc. Note này sẽ được gỡ xuống.</AppText>
      <View style={styles.wrap}>
        {REASONS.map((reason) => <Chip key={reason.value} label={reason.label} role="button" disabled={busy}
          onPress={() => notReally(reason.value)} />)}
        <Chip label="Bỏ qua" role="button" disabled={busy} onPress={() => notReally()} />
      </View>
    </View> : <View style={styles.group}>
      <AppText variant="hand" accessibilityRole="header">Bạn thấy có đúng không?</AppText>
      <View style={styles.wrap}>
        <AppButton title="Đúng vậy" style={styles.small} disabled={busy} onPress={confirm} />
        <AppButton title="Không hẳn" variant="secondary" style={styles.small} disabled={busy} onPress={() => setChoosingReason(true)} />
        <AppButton title="Gỡ note" variant="secondary" style={styles.small} disabled={busy} onPress={onHide} />
      </View>
    </View>}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {pattern.progress ? <ProgressNote progress={pattern.progress} /> : null}
    {!pattern.contentReviewed ? <AppText variant="caption"><AppText variant="caption" style={styles.bold}>Nội dung nháp.</AppText> Phần
      giải thích và các bước đang chờ người có chuyên môn duyệt.</AppText> : null}
    <AppText variant="caption">Đây không phải chẩn đoán: bạn là người quyết định điều gì đúng với mình.</AppText>
  </Sheet>;
}

/** Theo dõi trước/sau kế hoạch (spec 15 §4). Câu chữ do server viết, không nói "nhờ kế hoạch". */
function ProgressNote({ progress }: { progress: PatternProgress }) {
  return <View style={styles.progress}>
    <View style={styles.wrap}>
      <AppText variant="heading">Theo dõi sau khi bắt đầu</AppText>
      <Chip label={VERDICTS[progress.verdict]} />
    </View>
    <AppText>{progress.message}</AppText>
    {progress.verdict !== 'CHUA_DU' ? <AppText variant="caption">Trước: {progress.before.hits}/{progress.before.total} lần.
      Từ khi bắt đầu: {progress.after.hits}/{progress.after.total} lần.</AppText> : null}
    <AppText variant="caption">{progress.final ? 'Đã đủ 28 ngày, đây là kết quả cuối.' : `Cập nhật ngày ${formatShortDay(progress.checkedOn)}`}</AppText>
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  quote: { gap: Spacing.half, paddingLeft: Spacing.three - 4, borderLeftWidth: 4, borderColor: Palette.accent },
  progress: { gap: Spacing.two, padding: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control,
    backgroundColor: Palette.surface },
  error: { color: Palette.danger },
});
