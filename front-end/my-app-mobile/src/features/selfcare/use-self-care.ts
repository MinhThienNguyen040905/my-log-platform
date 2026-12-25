import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { successFeedback, tapFeedback } from '@/lib/haptics';
import { completeHabit, listGoals, undoHabit, updateGoal, type Goal, type Habit } from './api';
import { withTick } from './habit-days';

/** Mục tiêu và thói quen của người dùng. Đánh dấu hiện ngay, lưu hỏng thì trả lại như cũ. */
export function useSelfCare() {
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Tăng mỗi khi có thay đổi: danh sách tải trước thay đổi đó thì bỏ, tránh dấu vừa chạm nhảy về cũ. */
  const changes = useRef(0);
  const saving = useRef(new Set<string>());

  const load = useCallback(async () => {
    const seen = changes.current;
    try {
      const list = await listGoals();
      if (seen === changes.current) { setGoals(list); setLoadFailed(false); }
    } catch { if (seen === changes.current) setLoadFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggleDay = async (habit: Habit, date: string) => {
    const key = `${habit.id}:${date}`;
    if (saving.current.has(key)) return;
    const done = !habit.completedDates.includes(date);
    saving.current.add(key);
    changes.current += 1;
    setError(null);
    setGoals((list) => list && withTick(list, habit.id, date, done));
    tapFeedback();
    try {
      if (done) { await completeHabit(habit, date); successFeedback(); } else await undoHabit(habit.id, date);
    } catch (cause) {
      setGoals((list) => list && withTick(list, habit.id, date, !done));
      setError(cause instanceof ApiError && cause.status === 400
        ? 'Chưa lưu được ngày này. Ngày trước khi tạo thói quen thì không đánh dấu được.' : 'Chưa lưu được, bạn thử lại nhé.');
    } finally {
      saving.current.delete(key);
      if (!saving.current.size) void load();
    }
  };

  const toggleGoal = async (goal: Goal) => {
    changes.current += 1;
    setBusy(true); setError(null);
    tapFeedback();
    try { await updateGoal(goal, { status: goal.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED' }); successFeedback(); }
    catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409
        ? 'Mục tiêu này vừa được sửa ở nơi khác. Bạn xem lại rồi thử lần nữa nhé.' : 'Chưa lưu được, bạn thử lại nhé.');
    }
    await load();
    setBusy(false);
  };

  return { goals, loadFailed, error, busy, load, toggleDay, toggleGoal };
}
