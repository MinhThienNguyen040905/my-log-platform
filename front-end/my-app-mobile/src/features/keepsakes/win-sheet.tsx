import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Sheet, TextField } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { listEntries, type JournalSummary } from '@/features/journal/api';
import { formatFullDate, formatShortDay } from '@/lib/date';
import { winError, type Win, type WinInput } from './api';
import { DayPicker } from './day-picker';

/** Ghi hoặc sửa một tiến bộ nhỏ. Bản nháp nằm ở ngoài nên đóng nhầm không mất chữ. */
export function WinSheet({ win, today, draft, onDraft, onSave, onClose }: {
  win: Win | null; today: string; draft: WinInput; onDraft: (draft: WinInput) => void;
  /** Báo lỗi bằng cách ném ra; khi đó pop-up vẫn mở và giữ chữ. */
  onSave: (input: WinInput) => Promise<void>; onClose: () => void;
}) {
  const [pickingDay, setPickingDay] = useState(false);
  const [linking, setLinking] = useState(!!draft.journalEntryId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (part: Partial<WinInput>) => { if (!busy) { setError(null); onDraft({ ...draft, ...part }); } };
  const save = async () => {
    if (!draft.text.trim()) { setError('Bạn viết vài chữ rồi hãy lưu nhé.'); return; }
    setBusy(true); setError(null);
    try { await onSave(draft); onClose(); } catch (cause) { setError(winError(cause)); setBusy(false); }
  };
  return <Sheet visible title={win ? 'Sửa tiến bộ nhỏ' : 'Ghi một việc nhỏ'} onClose={onClose}>
    <TextField label="Bạn đã làm được gì?" value={draft.text} onChangeText={(text) => change({ text })} maxLength={500} multiline style={styles.text}
      placeholder="Hôm nay mình đã ra ngoài đi bộ mười phút." />
    <AppText variant="caption">Việc gì có ý nghĩa với bạn đều được, dù nhỏ đến đâu.</AppText>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: pickingDay }} accessibilityLabel={`Ngày: ${formatFullDate(draft.occurredOn)}. Đổi ngày`}
      onPress={() => setPickingDay((value) => !value)} style={styles.link}>
      <AppText>Ngày: {draft.occurredOn === today ? 'hôm nay' : formatFullDate(draft.occurredOn)}. <AppText style={styles.linkText}>Đổi ngày</AppText></AppText>
    </Pressable>
    {pickingDay ? <DayPicker value={draft.occurredOn} max={today} onChange={(occurredOn) => { change({ occurredOn }); setPickingDay(false); }} /> : null}
    {linking ? <EntryPicker value={draft.journalEntryId} onChange={(journalEntryId) => change({ journalEntryId })} />
      : <Pressable accessibilityRole="button" onPress={() => setLinking(true)} style={styles.link}>
        <AppText style={styles.linkText}>Gắn với bài nhật ký</AppText></Pressable>}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    <AppButton title={win ? 'Lưu' : 'Lưu lại'} loading={busy} onPress={() => void save()} />
  </Sheet>;
}

/** Chọn trong 20 bài gần nhất; bài cũ hơn đang gắn vẫn hiện để giữ hoặc gỡ. */
function EntryPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const [entries, setEntries] = useState<JournalSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [initial] = useState(value);
  const load = useCallback(() => listEntries(undefined, { limit: '20' })
    .then((page) => { setEntries(page.items); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { void load(); }, [load]);
  const older = initial && !entries?.some((entry) => entry.id === initial);
  const row = (id: string | null, label: string) => <Pressable key={id ?? 'none'} accessibilityRole="radio" accessibilityLabel={label}
    accessibilityState={{ selected: value === id }} onPress={() => onChange(id)} style={[styles.entry, value === id && styles.chosen]}>
    <AppText numberOfLines={2}>{label}</AppText></Pressable>;
  return <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Bài nhật ký">
    <AppText variant="eyebrow">GẮN VỚI BÀI NHẬT KÝ</AppText>
    {row(null, 'Không gắn bài nào')}
    {older ? row(initial, 'Bài đang gắn') : null}
    {entries?.map((entry) => row(entry.id, `${formatShortDay(entry.localDate)}: ${entry.title?.trim() || 'Bài không có tiêu đề'}`))}
    {failed ? <>
      <AppText accessibilityRole="alert">Chưa tải được danh sách bài.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={() => void load()} />
    </> : !entries ? <AppText variant="caption">Đang tải…</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  text: { minHeight: 96, maxHeight: 200, textAlignVertical: 'top' },
  group: { gap: Spacing.two },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontWeight: '700', textDecorationLine: 'underline' },
  entry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderWidth: 2,
    borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  chosen: { backgroundColor: Palette.accent },
  error: { color: Palette.danger },
});
