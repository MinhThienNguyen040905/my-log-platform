import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, StatusView } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import type { Goal, Habit } from './api';
import { GoalSheet } from './goal-sheet';
import { GoalsChecklist } from './goals-checklist';
import { HabitSheet } from './habit-sheet';
import { useSelfCare } from './use-self-care';
import { WeeklyHabits } from './weekly-habits';

type Open = { kind: 'goal'; goal: Goal | null } | { kind: 'habit'; habit: Habit | null; title?: string };

/** Thói quen và mục tiêu trong tab Góc thấu hiểu (spec UC-16 mục 7). Thêm và sửa mở pop-up để bàn phím không che ô nhập. */
export function SelfCareSection() {
  const { goals, loadFailed, error, busy, load, toggleDay, toggleGoal } = useSelfCare();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const reload = () => void load();

  if (!goals) return loadFailed
    ? <StatusView icon="cloud-offline-outline" title="Chưa tải được thói quen và mục tiêu" message="Bạn kiểm tra mạng rồi thử lại nhé." onRetry={reload} />
    : <AppText variant="caption">Đang tải…</AppText>;
  return <View style={styles.stack}>
    {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
    {loadFailed ? <AppText variant="caption" accessibilityRole="alert">Chưa cập nhật được, bạn đang xem dữ liệu tải lần trước.</AppText> : null}
    <WeeklyHabits goals={goals} onToggle={(habit, date) => void toggleDay(habit, date)}
      onEdit={(habit) => setOpen({ kind: 'habit', habit })} onAdd={(title) => setOpen({ kind: 'habit', habit: null, title })} />
    <GoalsChecklist goals={goals} busy={busy} onToggle={(goal) => void toggleGoal(goal)}
      onEdit={(goal) => setOpen({ kind: 'goal', goal })} onAdd={() => setOpen({ kind: 'goal', goal: null })} />
    {/* Chỉ gắn khi mở để form khởi tạo lại từ dữ liệu đang sửa. */}
    {open?.kind === 'goal' ? <GoalSheet goal={open.goal} onClose={close} onSaved={reload} /> : null}
    {open?.kind === 'habit' ? <HabitSheet habit={open.habit} title={open.title} goals={goals} onClose={close} onSaved={reload} /> : null}
  </View>;
}

const styles = StyleSheet.create({ stack: { gap: Spacing.four }, error: { color: Palette.danger } });
