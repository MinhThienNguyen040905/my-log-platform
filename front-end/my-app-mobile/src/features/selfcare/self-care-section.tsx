import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppText, IconButton, PaperCard, StatusView } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { toLocalDate } from '@/lib/date';
import { successFeedback, tapFeedback } from '@/lib/haptics';
import { completeHabit, deleteGoal, deleteHabit, listGoals, undoHabit, type Goal, type Habit } from './api';
import { GoalSheet } from './goal-sheet';
import { HabitSheet } from './habit-sheet';
import { categoryLabel, unitLabel, WEEKDAYS } from './labels';

/** Ngày hôm nay theo múi giờ hồ sơ (`YYYY-MM-DD`). */
function todayIn(timezone: string) {
  try { return new Date().toLocaleDateString('sv-SE', { timeZone: timezone }); } catch { return toLocalDate(new Date()); }
}
/** 7 ngày của tuần chứa `today`, bắt đầu Thứ Hai. */
function weekOf(today: string): string[] {
  const [y, m, d] = today.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const monday = new Date(base); monday.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => { const day = new Date(monday); day.setDate(monday.getDate() + i); return toLocalDate(day); });
}
function scheduled(habit: Habit, weekday: number) {
  return habit.frequencyType !== 'WEEKLY' || !habit.daysOfWeek?.length || habit.daysOfWeek.includes(weekday);
}
function confirm(title: string, message: string, action: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title} ${message}`)) action(); return; }
  Alert.alert(title, message, [{ text: 'Hủy', style: 'cancel' }, { text: 'Xóa', style: 'destructive', onPress: action }]);
}

function HabitRow({ habit, week, today, busy, onToggle }: { habit: Habit; week: string[]; today: string; busy: boolean;
  onToggle: (habit: Habit, date: string, done: boolean) => void }) {
  const done = new Set(habit.completedDates);
  return <View style={styles.habit}>
    <View style={styles.habitHead}>
      <AppText variant="heading" style={styles.flex} numberOfLines={2}>{habit.title}</AppText>
      <View style={styles.streak} accessible accessibilityLabel={`Chuỗi ${habit.streak} ngày`}>
        <Ionicons name="flame-outline" size={16} color={Palette.ink} /><AppText variant="caption">{habit.streak} ngày</AppText>
      </View>
    </View>
    <AppText variant="caption">{habit.targetValue} {unitLabel(habit.unit)} · {habit.frequencyType === 'WEEKLY'
      ? (habit.daysOfWeek ?? []).map((value) => WEEKDAYS.find((day) => day.value === value)?.short).join(', ') : 'mỗi ngày'}</AppText>
    <View style={styles.week}>{week.map((date, index) => {
      const isDone = done.has(date);
      const future = date > today;
      const planned = scheduled(habit, index + 1);
      const label = `${WEEKDAYS[index].short}${date === today ? ' (hôm nay)' : ''}: ${isDone ? 'đã làm' : planned ? 'chưa làm' : 'không có lịch'}`;
      return <Pressable key={date} disabled={future || busy} accessibilityRole="checkbox" accessibilityLabel={`${habit.title}, ${label}`}
        accessibilityState={{ checked: isDone, disabled: future || busy }}
        onPress={() => onToggle(habit, date, isDone)} style={styles.dayCell}>
        <AppText variant="caption" style={[styles.dayLabel, date === today && styles.todayLabel]}>{WEEKDAYS[index].short}</AppText>
        <View style={[styles.dayBox, !planned && styles.dayOff, isDone && styles.dayDone, date === today && styles.dayToday, future && styles.dayFuture]}>
          {isDone ? <Ionicons name="checkmark" size={18} color={Palette.ink} /> : null}
        </View>
      </Pressable>;
    })}</View>
  </View>;
}

/** Mục tiêu và thói quen trong tab Góc thấu hiểu (spec UC-16 mục 7). */
export function SelfCareSection({ timezone }: { timezone: string }) {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [goalSheet, setGoalSheet] = useState<{ goal: Goal | null } | null>(null);
  const [habitSheet, setHabitSheet] = useState<{ goalId: string | null; habit: Habit | null } | null>(null);
  const today = todayIn(timezone);
  const week = useMemo(() => weekOf(today), [today]);

  const load = useCallback(async () => {
    setError(null);
    try { setGoals(await listGoals()); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tải mục tiêu.'); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await operation(); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể cập nhật.'); }
    finally { setBusy(false); }
  };
  const toggle = (habit: Habit, date: string, done: boolean) => {
    tapFeedback();
    void run(async () => { if (done) await undoHabit(habit.id, date); else { await completeHabit(habit, date); successFeedback(); } });
  };

  const active = (goals ?? []).filter((goal) => goal.status !== 'ARCHIVED');
  const habits = active.flatMap((goal) => goal.habits.filter((habit) => habit.status !== 'ARCHIVED'));

  return <View style={styles.stack}>
    <View style={styles.sectionHead}>
      <AppText variant="title" accessibilityRole="header" style={styles.flex}>Thói quen tuần này</AppText>
    </View>
    {error ? <StatusView icon="cloud-offline-outline" title="Không thể tải mục tiêu" message={error} onRetry={() => void load()} /> : null}
    {!goals && !error ? <AppText variant="caption">Đang tải…</AppText> : null}
    {goals && !habits.length ? <AppText variant="caption">Chưa có thói quen. Thêm một thói quen nhỏ vào mục tiêu bên dưới.</AppText> : null}
    {habits.length ? <PaperCard style={styles.card}>{habits.map((habit) =>
      <HabitRow key={habit.id} habit={habit} week={week} today={today} busy={busy} onToggle={toggle} />)}</PaperCard> : null}

    <View style={styles.sectionHead}>
      <AppText variant="title" accessibilityRole="header" style={styles.flex}>Mục tiêu</AppText>
      <AppButton title="Thêm mục tiêu" variant="secondary" style={styles.small} onPress={() => setGoalSheet({ goal: null })} />
    </View>
    {goals && !active.length ? <StatusView icon="leaf-outline" title="Chưa có mục tiêu"
      message="Bắt đầu với một điều nhỏ bạn muốn vun đắp cho bản thân." /> : null}
    {active.map((goal) => <View key={goal.id} style={styles.goal}>
      <View style={styles.goalHead}>
        <View style={styles.flex}>
          <AppText variant="eyebrow" style={styles.muted}>{categoryLabel(goal.category).toUpperCase()}</AppText>
          <AppText variant="heading">{goal.title}</AppText>
        </View>
        <IconButton icon="create-outline" label={`Sửa mục tiêu ${goal.title}`} disabled={busy} onPress={() => setGoalSheet({ goal })} />
        <IconButton icon="trash-outline" label={`Xóa mục tiêu ${goal.title}`} color={Palette.danger} disabled={busy}
          onPress={() => confirm('Xóa mục tiêu?', 'Các thói quen và lần hoàn thành của mục tiêu này cũng bị xóa.',
            () => void run(() => deleteGoal(goal.id)))} />
      </View>
      {goal.description ? <AppText variant="caption">{goal.description}</AppText> : null}
      {goal.habits.map((habit) => <View key={habit.id} style={styles.habitLine}>
        <Ionicons name="repeat" size={16} color={Palette.secondary} />
        <AppText style={styles.flex} numberOfLines={1}>{habit.title}</AppText>
        <IconButton icon="create-outline" label={`Sửa thói quen ${habit.title}`} disabled={busy}
          onPress={() => setHabitSheet({ goalId: goal.id, habit })} />
        <IconButton icon="trash-outline" label={`Xóa thói quen ${habit.title}`} color={Palette.danger} disabled={busy}
          onPress={() => confirm('Xóa thói quen?', habit.title, () => void run(() => deleteHabit(habit.id)))} />
      </View>)}
      <Pressable accessibilityRole="button" accessibilityLabel={`Thêm thói quen cho ${goal.title}`} disabled={busy}
        onPress={() => setHabitSheet({ goalId: goal.id, habit: null })} style={styles.addHabit}>
        <Ionicons name="add-circle-outline" size={20} color={Palette.ink} /><AppText style={styles.addText}>Thêm thói quen</AppText>
      </Pressable>
    </View>)}

    {/* Gắn lại mỗi lần mở để form khởi tạo từ dữ liệu đang sửa. */}
    {goalSheet ? <GoalSheet key={goalSheet.goal?.id ?? 'new-goal'} visible goal={goalSheet.goal}
      onClose={() => setGoalSheet(null)} onSaved={() => void load()} /> : null}
    {habitSheet ? <HabitSheet key={habitSheet.habit?.id ?? `new-habit-${habitSheet.goalId}`} visible goalId={habitSheet.goalId}
      habit={habitSheet.habit} onClose={() => setHabitSheet(null)} onSaved={() => void load()} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  flex: { flex: 1 },
  muted: { color: Palette.secondary },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.three },
  small: { minHeight: 44, marginBottom: 0 },
  card: { gap: Spacing.four, marginRight: 4 },
  habit: { gap: Spacing.one },
  habitHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.two },
  dayCell: { alignItems: 'center', gap: 4, minWidth: 40 },
  dayLabel: { fontWeight: '700' },
  todayLabel: { color: Palette.ink },
  dayBox: { width: 34, height: 34, borderRadius: 10, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface,
    alignItems: 'center', justifyContent: 'center' },
  dayOff: { borderStyle: 'dashed', borderColor: Palette.secondary, backgroundColor: 'transparent' },
  dayDone: { backgroundColor: Palette.accent, borderStyle: 'solid', borderColor: Palette.ink },
  dayToday: { borderWidth: 3 },
  dayFuture: { opacity: 0.35 },
  goal: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card, borderWidth: 2, borderColor: Palette.ink,
    backgroundColor: Palette.surface },
  goalHead: { flexDirection: 'row', alignItems: 'center' },
  habitLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: Spacing.one },
  addHabit: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  addText: { fontWeight: '700' },
});
