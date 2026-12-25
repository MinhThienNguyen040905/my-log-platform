import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { AppButton, AppText, IconButton, PaperCard } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { getConsents, grantConsent, revokeConsent, type Consent } from '@/features/user/api';
import { confirmDelete } from '@/lib/confirm';
import { formatFullDate } from '@/lib/date';
import { createWin, deleteWin, getPreferences, listWins, updateWin, winError, type Win, type WinInput } from './api';
import { useDraft } from './use-draft';
import { WinSheet } from './win-sheet';

const PAGE = 20;
const MAX_PAGE = 50;

/** Ngăn Tiến bộ nhỏ (UC-19): điều người dùng tự ghi và câu lấy từ nhật ký khi họ đã bật. Không tổng số, chuỗi ngày hay điểm. */
export function WinsBox({ userId, today }: { userId: string; today: string }) {
  const [wins, setWins] = useState<Win[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useDraft<WinInput>(userId, 'win');
  const [open, setOpen] = useState<{ win: Win | null; edit: WinInput | null } | null>(null);
  const shown = useRef(PAGE);
  /** Lượt tải mới nhất; kết quả của lượt cũ thì bỏ. */
  const run = useRef(0);

  const load = useCallback(async () => {
    const id = ++run.current;
    try {
      // Tải lại đủ số mục đang xem để danh sách không co về trang đầu.
      const page = await listWins(null, Math.min(MAX_PAGE, shown.current));
      if (id !== run.current) return;
      shown.current = Math.max(PAGE, page.items.length);
      setWins(page.items); setCursor(page.nextCursor); setLoadFailed(false);
    } catch { if (id === run.current) setLoadFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const more = async () => {
    const id = ++run.current;
    setLoadingMore(true); setError(null);
    try {
      const page = await listWins(cursor, PAGE);
      if (id === run.current) {
        const next = [...(wins ?? []), ...page.items];
        shown.current = next.length;
        setWins(next); setCursor(page.nextCursor);
      }
    } catch (cause) { setError(winError(cause)); }
    finally { setLoadingMore(false); }
  };
  const save = async (win: Win | null, input: WinInput) => {
    setSaved(false);
    try { if (win) await updateWin(win, input); else { await createWin(input); setDraft(null); } }
    // Bản mới nhất cần có để lần lưu sau không bị từ chối vì phiên bản cũ.
    catch (cause) { void load(); throw cause; }
    setSaved(true);
    void load();
  };
  const remove = (win: Win) => confirmDelete(win.source === 'JOURNAL' ? 'Bỏ câu này?' : 'Xóa điều này?', win.source === 'JOURNAL'
    ? 'MyLog sẽ không lấy câu nào từ bài đó nữa. Bài nhật ký vẫn còn nguyên.' : 'Xóa rồi không lấy lại được.', () => {
    setError(null); setSaved(false);
    deleteWin(win.id).catch((cause) => setError(winError(cause))).finally(() => void load());
  });

  const editing = open?.win ? wins?.find((win) => win.id === open.win!.id) ?? open.win : null;
  return <View style={styles.stack}>
    <AppButton title={draft?.text.trim() ? 'Ghi tiếp điều đang dở' : 'Ghi một việc nhỏ'} onPress={() => { setSaved(false); setOpen({ win: null, edit: null }); }} />
    <View accessibilityLiveRegion="polite">{saved ? <AppText style={styles.bold}>Đã lưu.</AppText> : null}</View>
    <JournalWinsSwitch onChanged={() => void load()} />
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {loadFailed ? <View style={styles.start}>
      <AppText accessibilityRole="alert">Chưa tải được tiến bộ nhỏ.</AppText>
      <AppButton title="Thử lại" variant="secondary" style={styles.small} onPress={() => void load()} />
    </View> : !wins ? <AppText variant="caption">Đang tải…</AppText> : null}
    {wins && !wins.length ? <AppText>Chưa có gì ở đây. Bạn ghi điều đầu tiên lúc nào cũng được.</AppText> : null}
    {wins?.map((win) => <View key={win.id} style={styles.win}>
      <View style={styles.flex}>
        <AppText>{win.text}</AppText>
        <AppText variant="caption">{formatFullDate(win.occurredOn)}{win.source === 'JOURNAL' ? ' · Từ nhật ký' : ''}</AppText>
        {win.journalEntryId ? <Pressable accessibilityRole="link" style={styles.link}
          onPress={() => router.push({ pathname: '/journal-entry/[id]', params: { id: win.journalEntryId! } })}>
          <AppText style={styles.linkText}>Xem bài nhật ký</AppText></Pressable> : null}
      </View>
      <IconButton icon="create-outline" label={`Sửa: ${win.text}`} onPress={() => { setSaved(false);
        setOpen({ win, edit: { text: win.text, occurredOn: win.occurredOn, journalEntryId: win.journalEntryId } }); }} />
      <IconButton icon="trash-outline" label={`Xóa: ${win.text}`} onPress={() => remove(win)} />
    </View>)}
    {cursor ? <AppButton title={loadingMore ? 'Đang tải…' : 'Xem thêm'} variant="secondary" disabled={loadingMore} onPress={() => void more()} /> : null}

    {open ? <WinSheet key={open.win?.id ?? 'new'} win={editing} today={today} onClose={() => setOpen(null)}
      draft={open.edit ?? draft ?? { text: '', occurredOn: today, journalEntryId: null }}
      onDraft={(input) => { if (open.edit) setOpen({ ...open, edit: input }); else setDraft(input); }}
      onSave={(input) => save(editing, input)} /> : null}
  </View>;
}

const CONSENT = 'SMALL_WINS';
/** Phiên bản của phần giải thích bên dưới, dùng chung với web; đổi điều người dùng đồng ý thì đổi cả hai. */
const CONSENT_VERSION = 'sw-v1';

/** Bật/tắt câu lấy từ nhật ký. Máy chủ chưa làm được thì ẩn, trừ khi đang bật (để còn tắt được). */
function JournalWinsSwitch({ onChanged }: { onChanged: () => void }) {
  const [consents, setConsents] = useState<Consent[] | null>(null);
  const [available, setAvailable] = useState(false);
  const [pending, setPending] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [list, preferences] = await Promise.all([getConsents().catch(() => null), getPreferences().catch(() => null)]);
    if (list) setConsents(list);
    if (preferences) setAvailable(preferences.journalWinsAvailable);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const granted = (type: string) => consents?.find((item) => item.type === type && item.granted);
  const current = granted(CONSENT);
  const on = !!current;
  if (!consents || (!on && !available)) return null;
  const change = async (value: boolean) => {
    setPending(value); setFailed(false);
    try { if (value) await grantConsent(CONSENT, CONSENT_VERSION); else if (current) await revokeConsent(current); }
    catch { setFailed(true); }
    await load();
    setPending(null);
    onChanged();
  };
  return <PaperCard style={styles.switch}>
    <View style={styles.row}>
      <AppText style={[styles.bold, styles.flex]}>Hiện tiến bộ nhỏ từ nhật ký</AppText>
      <Switch accessibilityLabel="Hiện tiến bộ nhỏ từ nhật ký" value={pending ?? on} disabled={pending !== null} onValueChange={(value) => void change(value)}
        trackColor={{ false: Palette.muted, true: Palette.accent }} thumbColor={Palette.ink} />
    </View>
    <AppText variant="caption">AI đọc các bài trong 30 ngày gần nhất và chép lại nguyên văn tối đa một câu mỗi bài. Nhiều bài sẽ không có câu nào.</AppText>
    <AppText variant="caption">{on ? 'Bài mới viết có thể mất vài phút mới hiện. Tắt đi thì những câu này biến mất, còn điều bạn tự ghi hoặc đã sửa vẫn ở lại.'
      : 'Đang tắt, AI không đọc bài nào cho phần này.'}</AppText>
    {on && !granted('AI_PROCESSING') ? <AppText style={styles.bold}>Phần này cần bật thêm quyền Phân tích bài viết.</AppText> : null}
    {failed ? <AppText accessibilityRole="alert" style={styles.error}>Chưa làm được. Bạn thử lại nhé.</AppText> : null}
  </PaperCard>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  start: { alignItems: 'flex-start', gap: Spacing.two },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  switch: { marginRight: 4 },
  win: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.three, paddingVertical: Spacing.two, borderWidth: 2,
    borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontWeight: '700', textDecorationLine: 'underline' },
});
