import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, Chip, IconButton, PaperCard } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { formatDay, parseLocalDate } from '@/lib/date';
import type { Goal, Habit } from './api';
import { canTick, listHabits, monthWeeks, todayIn, weekOf } from './habit-days';
import { HABIT_STARTERS, HABIT_STATUSES, WEEKDAYS } from './labels';
import { useTheme } from '@/providers/ThemeProvider';

/** Thói quen tuần này (spec UC-16): mỗi thói quen bảy ngày, đánh dấu được các ngày đã qua; mở thêm cả tháng khi cần. */
export function WeeklyHabits({ goals, onToggle, onEdit, onAdd }: {
  goals: Goal[]; onToggle: (habit: Habit, date: string) => void; onEdit: (habit: Habit) => void; onAdd: (title?: string) => void;
}) {
  const [month, setMonth] = useState(false);
  const rows = listHabits(goals);
  const tracked = rows.filter((row) => row.trackable).map((row) => row.habit);
  const doneToday = tracked.filter((habit) => habit.completedDates.includes(todayIn(habit.timezone))).length;

  return <PaperCard style={styles.card}>
    <View style={styles.head}>
      <AppText variant="hand" accessibilityRole="header">Thói quen tuần này</AppText>
      {tracked.length ? <AppText variant="caption" accessibilityLiveRegion="polite">Hôm nay: {doneToday}/{tracked.length}. Chạm vào ngày để
        đánh dấu, kể cả ngày trước đó.</AppText> : null}
    </View>
    {!rows.length ? <>
      <AppText>Bạn chưa có thói quen nào đang theo dõi. Thêm một việc nhỏ khi bạn muốn nhé.</AppText>
      <View style={styles.wrap}>{HABIT_STARTERS.map((title) =>
        <Chip key={title} role="button" label={`+ ${title}`} onPress={() => onAdd(title)} />)}</View>
    </> : null}
    {rows.map(({ habit, trackable }) => <HabitRow key={habit.id} habit={habit} trackable={trackable} month={month}
      onToggle={onToggle} onEdit={onEdit} />)}
    <View style={styles.wrap}>
      <AppButton title="Thêm thói quen" variant="secondary" style={styles.small} onPress={() => onAdd()} />
      {tracked.length ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: month }} style={styles.link}
        onPress={() => setMonth((value) => !value)}>
        <AppText style={styles.linkText}>{month ? 'Ẩn cả tháng' : 'Xem cả tháng'}</AppText>
      </Pressable> : null}
    </View>
  </PaperCard>;
}

function HabitRow({ habit, trackable, month, onToggle, onEdit }: {
  habit: Habit; trackable: boolean; month: boolean; onToggle: (habit: Habit, date: string) => void; onEdit: (habit: Habit) => void;
}) {
  const theme = useTheme();
  const today = todayIn(habit.timezone);
  const week = weekOf(today);
  const done = week.filter((date) => habit.completedDates.includes(date)).length;
  const cell = (date: string, label: string) => {
    const checked = habit.completedDates.includes(date);
    const open = canTick(habit, date, today);
    return <Pressable key={date} disabled={!open} accessibilityRole="checkbox" accessibilityLabel={`${habit.title}, ${formatDay(date)}`}
      accessibilityState={{ checked, disabled: !open }} onPress={() => onToggle(habit, date)}
      style={({ pressed }) => [styles.day, !open && styles.closed, checked && { backgroundColor: theme.done }, date === today && styles.today, pressed && styles.pressed]}>
      <AppText maxFontSizeMultiplier={1.2} style={[styles.dayText, !open && styles.closedText]}>{label}</AppText>
      {checked ? <Ionicons name="checkmark" size={14} color={Palette.ink} /> : null}
    </Pressable>;
  };
  return <View style={styles.habit}>
    <View style={styles.row}>
      <View style={styles.flex}>
        <AppText style={styles.bold}>{habit.title}</AppText>
        <AppText variant="caption">{trackable ? `${done} lần tuần này`
          : habit.status === 'ACTIVE' ? 'Mục tiêu đang dừng' : HABIT_STATUSES[habit.status] ?? habit.status}</AppText>
      </View>
      <IconButton icon="create-outline" label={`Sửa thói quen ${habit.title}`} onPress={() => onEdit(habit)} />
    </View>
    {trackable ? <View style={styles.days}>{week.map((date, index) => cell(date, WEEKDAYS[index].short))}</View> : null}
    {trackable && month ? <View style={styles.month}>
      <AppText variant="hand" style={styles.monthName}>Tháng {parseLocalDate(today).getMonth() + 1}</AppText>
      {monthWeeks(today).map((days, row) => <View key={row} style={styles.days}>{days.map((date, index) =>
        date ? cell(date, String(Number(date.slice(8)))) : <View key={index} style={styles.blank} />)}</View>)}
    </View> : null}
    {trackable && habit.moodAssociation?.interpretation ? <AppText variant="caption">{habit.moodAssociation.interpretation}</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three, marginRight: 4, backgroundColor: Palette.surface },
  head: { gap: Spacing.one },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  small: { minHeight: 44, paddingHorizontal: Spacing.three - 4 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.one },
  linkText: { fontWeight: '700', textDecorationLine: 'underline' },
  habit: { gap: Spacing.two, paddingTop: Spacing.two, borderTopWidth: 1, borderColor: Palette.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  days: { flexDirection: 'row', gap: 5 },
  day: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.surface },
  dayText: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  closed: { borderStyle: 'dashed', borderWidth: 1, borderColor: Palette.secondary },
  closedText: { color: Palette.secondary, fontWeight: '400' },
  today: { borderWidth: 3 },
  pressed: { transform: [{ scale: 0.95 }] },
  blank: { flex: 1 },
  month: { gap: 5 },
  monthName: { fontSize: 20, lineHeight: 28 },
});
