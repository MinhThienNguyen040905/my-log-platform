import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, IconButton, StatusView } from '@/components/ui';
import { moodInfo } from '@/constants/labels';
import { Palette, Spacing } from '@/constants/theme';
import { formatDay, formatMonth, parseLocalDate, toLocalDate, WEEKDAY_SHORT } from '@/lib/date';
import { tapFeedback } from '@/lib/haptics';
import { dailyCounts, type DailyCount } from './api';

/** Ô của lưới tháng, bắt đầu từ Thứ Hai; `null` là ô trống. */
function monthCells(month: Date): (string | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: (first.getDay() + 6) % 7 }, () => null);
  for (let day = 1; day <= days; day++) cells.push(toLocalDate(new Date(month.getFullYear(), month.getMonth(), day)));
  while (cells.length % 7) cells.push(null);
  return cells;
}

type Props = { selected: string | null; onSelect: (date: string) => void };

/** Lịch tháng từ `/journal-entries/daily-counts`; chấm màu là tâm trạng của bài gần nhất trong ngày. */
export function MonthCalendar({ selected, onSelect }: Props) {
  const today = toLocalDate(new Date());
  const [month, setMonth] = useState(() => {
    const base = selected ? parseLocalDate(selected) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [attempt, setAttempt] = useState(0);
  // Kết quả gắn với tháng + lần thử đã yêu cầu; đang tải khi kết quả chưa khớp yêu cầu hiện tại.
  const [result, setResult] = useState<{ key: string; counts: Record<string, DailyCount>; error: string | null } | null>(null);
  const cells = useMemo(() => monthCells(month), [month]);
  const isCurrentMonth = month.getFullYear() === new Date().getFullYear() && month.getMonth() === new Date().getMonth();
  const requestKey = `${toLocalDate(month)}#${attempt}`;
  const loading = result?.key !== requestKey;
  const counts = result?.counts ?? {};
  const error = loading ? null : result?.error ?? null;

  useEffect(() => {
    let active = true;
    const from = toLocalDate(month);
    const to = toLocalDate(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    dailyCounts(from, to)
      .then((days) => { if (active) setResult({ key: requestKey, counts: Object.fromEntries(days.map((day) => [day.date, day])), error: null }); })
      .catch((cause) => { if (active) setResult({ key: requestKey, counts: {}, error: cause instanceof Error ? cause.message : 'Không thể tải lịch.' }); });
    return () => { active = false; };
  }, [month, requestKey]);

  const written = Object.values(counts).filter((day) => day.count > 0).length;
  const shift = (delta: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));

  return <View>
    <View style={styles.monthBar}>
      <IconButton icon="chevron-back" label="Tháng trước" onPress={() => shift(-1)} />
      <View style={styles.monthTitle}>
        <AppText variant="heading" accessibilityRole="header">{formatMonth(month)}</AppText>
        <AppText variant="caption">{loading ? 'Đang tải…' : `${written} ngày có viết`}</AppText>
      </View>
      <IconButton icon="chevron-forward" label="Tháng sau" disabled={isCurrentMonth} onPress={() => shift(1)} />
    </View>
    <View style={styles.row}>{WEEKDAY_SHORT.map((day) => <AppText key={day} variant="caption" style={styles.weekday}>{day}</AppText>)}</View>
    <View style={styles.grid}>{cells.map((date, index) => {
      if (!date) return <View key={`empty-${index}`} style={styles.cell} />;
      const count = counts[date]?.count ?? 0;
      const mood = moodInfo(counts[date]?.latestMoodCode);
      const isFuture = date > today;
      const isSelected = date === selected;
      return <Pressable key={date} disabled={isFuture} onPress={() => { tapFeedback(); onSelect(date); }}
        accessibilityRole="button" accessibilityState={{ selected: isSelected, disabled: isFuture }}
        accessibilityLabel={`${formatDay(date)}, ${count ? `${count} trang` : 'chưa viết'}${mood ? `, tâm trạng ${mood.label}` : ''}`}
        style={[styles.cell, styles.day, date === today && styles.today, isSelected && styles.selected, isFuture && styles.future]}>
        <AppText style={[styles.dayNumber, count > 0 && styles.written]}>{Number(date.slice(8))}</AppText>
        {count > 0 ? <View style={[styles.dot, { backgroundColor: mood?.color ?? Palette.ink }]} /> : <View style={styles.dotSpace} />}
      </Pressable>;
    })}</View>
    {error ? <StatusView icon="cloud-offline-outline" title="Không thể tải lịch" message={error} onRetry={() => setAttempt((n) => n + 1)} /> : null}
  </View>;
}

const styles = StyleSheet.create({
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
  written: { fontWeight: '800' },
  dot: { width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: Palette.ink },
  dotSpace: { height: 7 },
});
