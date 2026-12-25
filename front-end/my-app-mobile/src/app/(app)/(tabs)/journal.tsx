import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { AppText, CardSkeleton, Screen, Sheet, StatusView, TAB_EDGES } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { JournalCard } from '@/features/journal/JournalCard';
import { listEntries, searchEntries, type JournalSummary } from '@/features/journal/api';
import { MonthCalendar } from '@/features/journal/month-calendar';
import { StreakBadge } from '@/features/overview/streak-badge';
import { formatDay, formatMonth } from '@/lib/date';
import { tapFeedback } from '@/lib/haptics';

type Row = { kind: 'month'; key: string; label: string } | { kind: 'entry'; key: string; entry: JournalSummary };

/** Chèn tiêu đề tháng giữa các bài (danh sách đã sắp mới nhất trước). */
function toRows(items: JournalSummary[]): Row[] {
  const rows: Row[] = [];
  let month = '';
  for (const entry of items) {
    const current = entry.localDate.slice(0, 7);
    if (current !== month) { month = current; rows.push({ kind: 'month', key: `m-${current}`, label: formatMonth(`${current}-01`) }); }
    rows.push({ kind: 'entry', key: entry.id, entry });
  }
  return rows;
}

export default function JournalScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const name = session.profile?.penName || session.profile?.displayName || 'bạn';
  const [items, setItems] = useState<JournalSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'refreshing' | 'more'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (mode: 'loading' | 'refreshing' | 'more', next?: string | null) => {
    const id = ++request.current;
    setStatus(mode); setError(null);
    try {
      // Tìm theo tiêu đề và lọc theo ngày không dùng đồng thời (spec UC-09 mục 7).
      const page = activeQuery ? await searchEntries(activeQuery, next)
        : await listEntries(next ?? undefined, day ? { from: day, to: day } : {});
      if (id !== request.current) return;
      setItems((previous) => next ? [...previous, ...page.items.filter((item) => !previous.some((old) => old.id === item.id))] : page.items);
      setCursor(page.nextCursor);
    } catch (cause) {
      if (id === request.current) setError(cause instanceof Error ? cause.message : 'Không thể tải nhật ký.');
    } finally { if (id === request.current) setStatus('idle'); }
  }, [activeQuery, day]);
  const pickDay = (date: string) => { setCalendarOpen(false); setQuery(''); setActiveQuery(''); setDay(date); };

  useFocusEffect(useCallback(() => { if (userId) void load('loading', null); }, [userId, load]));
  // Tìm sau khi người dùng ngừng gõ một chút.
  useEffect(() => {
    const timer = setTimeout(() => setActiveQuery(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const rows = useMemo(() => toRows(items), [items]);
  const firstLoad = status === 'loading' && !items.length;

  const header = <View style={styles.header}>
    <AppText variant="eyebrow">MYLOG · NHẬT KÝ CỦA BẠN</AppText>
    <AppText variant="display" accessibilityRole="header">Chào {name}.</AppText>
    <AppText variant="caption">Mỗi trang viết có thể bắt đầu từ một điều nhỏ.</AppText>
    <StreakBadge />
    <View style={styles.search}>
      <Ionicons name={day ? 'calendar' : 'search'} size={18} color={day ? Palette.ink : Palette.secondary} />
      {/* Đang lọc theo ngày: ngày hiện ngay trong ô tìm kiếm, nút ✕ bỏ lọc (spec UC-09). */}
      {day
        ? <Pressable style={styles.dayFilter} accessibilityRole="button" accessibilityLabel={`Đang xem ngày ${formatDay(day)}. Chạm để đổi ngày`}
          onPress={() => setCalendarOpen(true)}>
          <AppText style={styles.dayText} numberOfLines={1}>{formatDay(day)}</AppText>
        </Pressable>
        : <TextInput value={query} onChangeText={setQuery}
          placeholder="Tìm theo tiêu đề" placeholderTextColor={Palette.secondary}
          accessibilityLabel="Tìm nhật ký theo tiêu đề" returnKeyType="search" style={styles.searchInput} />}
      {query || day ? <Pressable accessibilityRole="button" accessibilityLabel={day ? 'Bỏ lọc theo ngày' : 'Xóa tìm kiếm'} hitSlop={10}
        onPress={() => { setQuery(''); setDay(null); }} style={styles.clear}>
        <Ionicons name="close-circle" size={20} color={Palette.secondary} /></Pressable> : null}
      <View style={styles.divider} />
      <Pressable accessibilityRole="button" accessibilityLabel="Mở lịch" hitSlop={8} onPress={() => setCalendarOpen(true)}
        style={[styles.calendarButton, day && styles.calendarActive]}>
        <Ionicons name={day ? 'calendar' : 'calendar-outline'} size={20} color={Palette.ink} />
      </Pressable>
    </View>
    {firstLoad ? <CardSkeleton /> : null}
    {error ? <StatusView icon="cloud-offline-outline" title="Không thể tải nhật ký" message={error} onRetry={() => void load('loading', null)} /> : null}
  </View>;

  const empty = !firstLoad && !error && status !== 'refreshing'
    ? day
      ? <StatusView icon="calendar-outline" title="Chưa có trang nào trong ngày này" message="Chọn ngày khác trên lịch hoặc bỏ lọc." />
      : activeQuery
      ? <StatusView icon="search-outline" title="Không tìm thấy trang nào" message={`Không có tiêu đề khớp với “${activeQuery}”.`} />
      : <StatusView icon="leaf-outline" title="Chưa có trang nào" message="Bắt đầu bằng một điều bạn muốn nhớ hôm nay." />
    : null;

  return <Screen scroll={false} edges={TAB_EDGES}>
    <FlatList
      data={firstLoad || error ? [] : rows}
      keyExtractor={(row) => row.key}
      renderItem={({ item }) => item.kind === 'month'
        ? <AppText variant="eyebrow" style={styles.month} accessibilityRole="header">{item.label.toUpperCase()}</AppText>
        : <JournalCard entry={item.entry}
          onPress={() => router.push({ pathname: '/journal-entry/[id]', params: { id: item.entry.id } })} />}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={status === 'more' ? <ActivityIndicator style={styles.more} color={Palette.ink} /> : <View style={styles.footer} />}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReachedThreshold={0.4}
      onEndReached={() => { if (cursor && status === 'idle') void load('more', cursor); }}
      refreshControl={<RefreshControl refreshing={status === 'refreshing'} tintColor={Palette.ink}
        onRefresh={() => void load('refreshing', null)} />}
    />
    <Pressable accessibilityRole="button" accessibilityLabel="Viết trang mới"
      onPress={() => { tapFeedback(); router.push('/journal-editor'); }}
      style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}>
      <Ionicons name="add" size={30} color={Palette.ink} />
    </Pressable>
    <Sheet visible={calendarOpen} title="Lịch nhật ký" onClose={() => setCalendarOpen(false)}>
      <MonthCalendar selected={day} onSelect={pickDay} />
    </Sheet>
  </Screen>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.four, gap: Spacing.three },
  header: { gap: Spacing.two, paddingTop: Spacing.three },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.two, minHeight: 48,
    paddingHorizontal: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control,
    backgroundColor: Palette.surface },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, color: Palette.ink, paddingVertical: Spacing.two },
  divider: { width: 2, alignSelf: 'stretch', marginVertical: 10, backgroundColor: Palette.muted },
  calendarButton: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  calendarActive: { backgroundColor: Palette.accent },
  dayFilter: { flex: 1, paddingVertical: Spacing.two },
  dayText: { fontSize: 16, fontWeight: '700' },
  clear: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  month: { marginTop: Spacing.three, color: Palette.secondary },
  more: { paddingVertical: Spacing.four },
  footer: { height: 96 },
  fab: { position: 'absolute', right: Spacing.four, bottom: Spacing.four, width: 60, height: 60, borderRadius: 20,
    backgroundColor: Palette.accent, borderWidth: 2, borderColor: Palette.ink, alignItems: 'center', justifyContent: 'center',
    shadowColor: Palette.ink, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 6 },
  fabPressed: { transform: [{ translateX: 2 }, { translateY: 2 }], shadowOpacity: 0, elevation: 0 },
});
