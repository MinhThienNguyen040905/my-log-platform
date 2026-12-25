import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, PaperCard } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { listSessions, revokeOtherSessions, revokeSession, type AccountSession } from '@/features/overview/api';
import { confirmAction } from '@/lib/confirm';
import { formatFullDate, toLocalDate } from '@/lib/date';

const VISIBLE = 5;
const lastSeen = (item: AccountSession) => item.lastUsedAt ?? item.createdAt;

/** Phiên khác gộp theo tên máy, dùng gần nhất trước (như web). */
function groupDevices(sessions: AccountSession[]) {
  const groups = new Map<string, AccountSession[]>();
  for (const item of sessions) {
    if (item.current) continue;
    const name = item.deviceName || 'Thiết bị không rõ tên';
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].map(([name, items]) => ({ name, items, last: items.map(lastSeen).sort()[items.length - 1] }))
    .sort((a, b) => b.last.localeCompare(a.last));
}

/** Thiết bị đang đăng nhập (UC-06). `reloadKey` đổi thì tải lại, ví dụ sau khi đổi mật khẩu. */
export function DevicesCard({ reloadKey }: { reloadKey: number }) {
  const [sessions, setSessions] = useState<AccountSession[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setSessions(await listSessions()); setLoadFailed(false); } catch { setLoadFailed(true); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `reloadKey` chỉ để chạy lại.
  useFocusEffect(useCallback(() => { void load(); }, [load, reloadKey]));
  const act = async (operation: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await operation(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa đăng xuất được thiết bị. Vui lòng thử lại.'); }
    finally { await load(); setBusy(false); }
  };
  const current = sessions?.find((item) => item.current);
  const others = groupDevices(sessions ?? []);
  return <PaperCard style={styles.card}>
    <AppText variant="heading" accessibilityRole="header">Thiết bị đang đăng nhập</AppText>
    {!sessions && !loadFailed ? <AppText variant="caption">Đang tải…</AppText> : null}
    {loadFailed ? <View style={styles.item}>
      <AppText accessibilityRole="alert">Chưa tải được danh sách thiết bị.</AppText>
      <AppButton title="Thử lại" variant="secondary" onPress={() => void load()} />
    </View> : null}
    {current ? <AppText style={styles.bold}>{current.deviceName || 'Thiết bị không rõ tên'} · Thiết bị này</AppText> : null}
    {(showAll ? others : others.slice(0, VISIBLE)).map((group) => <View key={group.name} style={styles.item}>
      <AppText>{group.name}{group.items.length > 1 ? ` · ${group.items.length} phiên` : ''}</AppText>
      <AppText variant="caption">Dùng gần nhất {formatFullDate(toLocalDate(new Date(group.last)))}</AppText>
      <AppButton title="Đăng xuất" accessibilityLabel={`Đăng xuất ${group.name}`} disabled={busy} variant="secondary"
        onPress={() => confirmAction('Đăng xuất thiết bị?', `${group.name} sẽ phải đăng nhập lại.`, { yes: 'Đăng xuất', no: 'Giữ lại' },
          () => void act(() => Promise.all(group.items.map((item) => revokeSession(item.id)))))} />
    </View>)}
    {others.length > VISIBLE ? <AppButton title={showAll ? 'Thu gọn' : `Xem tất cả (${others.length})`} variant="secondary" onPress={() => setShowAll(!showAll)} /> : null}
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {others.length ? <AppButton title="Đăng xuất các thiết bị khác" disabled={busy} variant="secondary"
      onPress={() => confirmAction('Đăng xuất các thiết bị khác?', 'Chỉ thiết bị này còn đăng nhập.', { yes: 'Đăng xuất', no: 'Giữ lại' },
        () => void act(revokeOtherSessions))} />
      : sessions ? <AppText variant="caption">Không có thiết bị nào khác đang đăng nhập.</AppText> : null}
  </PaperCard>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  item: { gap: Spacing.two },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
});
