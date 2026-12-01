import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, IconButton, Screen, ScreenHeader, StatusView, TAB_EDGES } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useProtectedProfile } from '@/features/auth/use-protected-profile';
import { JournalCard } from '@/features/journal/JournalCard';
import { dailyCounts, listEntries, type DailyCount, type JournalSummary } from '@/features/journal/api';
import { formatDay, formatMonth, toLocalDate, WEEKDAY_SHORT } from '@/lib/date';
import { tapFeedback } from '@/lib/haptics';

/** Ô của lưới tháng, bắt đầu từ Thứ Hai; `null` là ô trống đầu tháng. */
function monthCells(month: Date): (string | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: offset }, () => null);
  for (let day = 1; day <= days; day++) cells.push(toLocalDate(new Date(month.getFullYear(), month.getMonth(), day)));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export default function HistoryScreen() {
  const session = useProtectedProfile();
  const userId = session.profile?.userId;
  const today = toLocalDate(new Date());
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [counts, setCounts] = useState<Record<string, DailyCount>>({});
  const [loadingMonth, setLoadingMonth] = useState(true);
  const [monthError, setMonthError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [items, setItems] = useState<JournalSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);

  const cells = useMemo(() => monthCells(month), [month]);
  const isCurrentMonth = month.getFullYear() === new Date().getFullYear() && month.getMonth() === new Date().getMonth();

  const loadMonth = useCallback(async () => {
    const from = toLocalDate(month);
    const to = toLocalDate(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    setLoadingMonth(true); setMonthError(null);
    try { setCounts(Object.fromEntries((await dailyCounts(from, to)).map((day) => [day.date, day]))); }
    catch (cause) { setMonthError(cause instanceof Error ? cause.message : 'Không thể tải lịch.'); }
    finally { setLoadingMonth(false); }
  }, [month]);
  useFocusEffect(useCallback(() => { if (userId) void loadMonth(); }, [userId, loadMonth]));

  const loadDay = async (date: string, next?: string) => {
    setLoadingDay(true); setDayError(null);
    try {
      const page = await listEntries(next, { from: date, to: date });
      setItems((previous) => next ? [...previous, ...page.items.filter((item) => !previous.some((old) => old.id === item.id))] : page.items);
      setCursor(page.nextCursor);
    } catch (cause) { setDayError(cause instanceof Error ? cause.message : 'Không thể tải ngày này.'); }
    finally { setLoadingDay(false); }
  };
  const pick = (date: string) => { tapFeedback(); setSelected(date); setItems([]); setCursor(null); void loadDay(date); };
  const shift = (delta: number) => { setSelected(null); setItems([]); setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1)); };

  const written = Object.values(counts).filter((day) => day.count > 0).length;

  return <Screen edges={TAB_EDGES}>
    <ScreenHeader eyebrow="LỊCH" title="Một ngày trong sổ." subtitle="Chạm vào một ngày có chấm để xem những trang đã viết." />
    <View style={styles.calendar}>
      <View style={styles.monthBar}>
        <IconButton icon="chevron-back" label="Tháng trước" onPress={() => shift(-1)} />
        <View style={styles.monthTitle}>
          <AppText variant="heading" accessibilityRole="header">{formatMonth(month)}</AppText>
          <AppText variant="caption">{loadingMonth ? 'Đang tải…' : `${written} ngày có viết`}</AppText>
        </View>
        <IconButton icon="chevron-forward" label="Tháng sau" disabled={isCurrentMonth} onPress={() => shift(1)} />
      </View>
      <View style={styles.row}>{WEEKDAY_SHORT.map((day) =>
        <AppText key={day} variant="caption" style={styles.weekday}>{day}</AppText>)}</View>
      <View style={styles.grid}>
        {cells.map((date, index) => {
          if (!date) return <View key={`empty-${index}`} style={styles.cell} />;
          const info = counts[date];
          const count = info?.count ?? 0;
          const mood = moodInfo(info?.latestMoodCode);
          const isSelected = date === selected;
          const isFuture = date > today;
          return <Pressable key={date} disabled={isFuture} onPress={() => pick(date)}
            accessibilityRole="button" accessibilityState={{ selected: isSelected, disabled: isFuture }}
            accessibilityLabel={`${formatDay(date)}, ${count ? `${count} trang` : 'chưa viết'}${mood ? `, tâm trạng ${mood.label}` : ''}`}
            style={[styles.cell, styles.day, date === today && styles.today, isSelected && styles.selected, isFuture && styles.future]}>
            <AppText style={[styles.dayNumber, count > 0 && styles.dayWritten]}>{Number(date.slice(8))}</AppText>
            {count > 0 ? <View style={[styles.dot, { backgroundColor: mood?.color ?? Palette.ink }]} /> : <View style={styles.dotSpace} />}
          </Pressable>;
        })}
      </View>
    </View>
    {monthError ? <StatusView icon="cloud-offline-outline" title="Không thể tải lịch" message={monthError} onRetry={() => void loadMonth()} /> : null}

    {selected ? <View style={styles.dayList}>
      <AppText variant="title" accessibilityRole="header">{formatDay(selected)}</AppText>
      {dayError ? <StatusView title="Chưa thể xem ngày" message={dayError} onRetry={() => void loadDay(selected)} /> : null}
      {loadingDay && !items.length ? <ActivityIndicator color={Palette.ink} style={styles.loader} /> : null}
      {!loadingDay && !dayError && !items.length
        ? <StatusView icon="document-outline" title="Chưa có trang nào trong ngày này" /> : null}
      {items.map((entry) => <JournalCard key={entry.id} entry={entry}
        onPress={() => router.push({ pathname: '/journal-entry/[id]', params: { id: entry.id } })} />)}
      {cursor ? <AppButton title="Xem thêm" variant="secondary" loading={loadingDay} onPress={() => void loadDay(selected, cursor)} /> : null}
    </View> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  calendar: { backgroundColor: Palette.surface, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.card,
    padding: Spacing.two, marginRight: 4, marginBottom: Spacing.three,
    shadowColor: Palette.ink, shadowOffset: { width: 4, height: 4 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: Spacing.two },
  monthTitle: { alignItems: 'center' },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: Spacing.one },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2 },
  day: { alignItems: 'center', justifyContent: 'center', borderRadius: 12, gap: 2 },
  today: { borderWidth: 2, borderColor: Palette.ink },
  selected: { backgroundColor: Palette.accent },
  future: { opacity: 0.35 },
  dayNumber: { fontSize: 15, lineHeight: 18 },
  dayWritten: { fontWeight: '800' },
  dot: { width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: Palette.ink },
  dotSpace: { height: 7 },
  dayList: { gap: Spacing.three, paddingBottom: Spacing.five },
  loader: { paddingVertical: Spacing.four },
});
