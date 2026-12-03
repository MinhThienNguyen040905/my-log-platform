import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard, SegmentedControl, TextField } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api/client';
import { formatDay, toLocalDate } from '@/lib/date';
import { CATEGORY_LABELS, FEEDBACK_CATEGORIES, FEEDBACK_MAX_LENGTH, listMyFeedback, STATUS_LABELS, submitFeedback,
  type Feedback, type FeedbackCategory } from './api';

/** Gửi góp ý và theo dõi trạng thái; danh sách chỉ gồm góp ý của chính người dùng, không hiện mã ticket. */
export function FeedbackCard() {
  const [category, setCategory] = useState<FeedbackCategory>('IDEA');
  const [message, setMessage] = useState('');
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try { setItems(await listMyFeedback()); } catch { setLoadError(true); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const send = async () => {
    const text = message.trim();
    if (!text) { setStatus({ ok: false, text: 'Vui lòng nhập nội dung góp ý.' }); return; }
    setSending(true); setStatus(null);
    try {
      await submitFeedback(category, text);
      setMessage('');
      setStatus({ ok: true, text: 'Đã gửi góp ý. Bạn có thể theo dõi trạng thái ngay bên dưới.' });
      void load();
    } catch (cause) {
      setStatus({ ok: false, text: cause instanceof ApiError && cause.status === 429
        ? 'Bạn đã gửi 10 góp ý trong 1 giờ qua. Vui lòng thử lại sau.'
        : cause instanceof Error ? cause.message : 'Chưa thể gửi góp ý lúc này. Vui lòng thử lại.' });
    } finally { setSending(false); }
  };

  return <PaperCard style={styles.stack}>
    <AppText variant="heading">Góp ý và báo lỗi</AppText>
    <AppText variant="caption">Gửi đề xuất hoặc báo lỗi cho đội ngũ phát triển. Đừng dán nội dung nhật ký riêng tư vào đây.</AppText>
    <SegmentedControl accessibilityLabel="Loại góp ý" options={[...FEEDBACK_CATEGORIES]} value={category} onChange={setCategory} />
    <TextField label="Nội dung" multiline maxLength={FEEDBACK_MAX_LENGTH} value={message} onChangeText={setMessage}
      placeholder="Mô tả đề xuất hoặc vấn đề bạn gặp…" style={styles.message} textAlignVertical="top" editable={!sending} />
    <AppText variant="caption" style={styles.counter}>{message.length}/{FEEDBACK_MAX_LENGTH}</AppText>
    {status ? <AppText accessibilityRole={status.ok ? undefined : 'alert'} accessibilityLiveRegion="polite"
      style={status.ok ? styles.success : styles.error}>{status.text}</AppText> : null}
    <AppButton title="Gửi góp ý" loading={sending} onPress={() => void send()} />

    <View style={styles.history}>
      <AppText variant="eyebrow">GÓP Ý CỦA BẠN</AppText>
      {items === null && !loadError ? <AppText variant="caption">Đang tải…</AppText> : null}
      {loadError ? <View style={styles.stack}>
        <AppText variant="caption" accessibilityRole="alert">Không tải được góp ý đã gửi.</AppText>
        <AppButton title="Thử lại" variant="secondary" onPress={() => void load()} />
      </View> : null}
      {items?.length === 0 ? <AppText variant="caption">Bạn chưa gửi góp ý nào.</AppText> : null}
      {items?.map((item) => <View key={item.id} style={styles.item}>
        <View style={styles.itemHeader}>
          <AppText variant="eyebrow" style={styles.flex}>
            {CATEGORY_LABELS[item.category] ?? item.category} · {formatDay(toLocalDate(new Date(item.createdAt)))}
          </AppText>
          <AppText variant="caption" style={styles.badge}>{STATUS_LABELS[item.status] ?? item.status}</AppText>
        </View>
        <AppText numberOfLines={3}>{item.message}</AppText>
      </View>)}
    </View>
  </PaperCard>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  message: { minHeight: 110 },
  counter: { alignSelf: 'flex-end' },
  success: { color: Palette.ink, fontWeight: '700' },
  error: { color: Palette.danger, fontWeight: '700' },
  history: { gap: Spacing.two, borderTopWidth: 1, borderTopColor: Palette.muted, paddingTop: Spacing.three },
  item: { gap: Spacing.one, borderWidth: 1, borderColor: Palette.muted, borderRadius: Radius.control,
    backgroundColor: Palette.surface, padding: Spacing.three },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  badge: { borderWidth: 1, borderColor: Palette.ink, borderRadius: 6, paddingHorizontal: Spacing.two, color: Palette.ink, fontWeight: '700' },
});
