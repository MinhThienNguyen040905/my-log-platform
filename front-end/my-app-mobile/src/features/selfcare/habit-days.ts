import type { Goal, Habit } from './api';

/** Ngày hôm nay (`YYYY-MM-DD`) theo múi giờ của thói quen; backend cũng tính ngày đánh dấu theo múi giờ này. */
export function todayIn(timezone?: string, now = new Date()): string {
  try { return now.toLocaleDateString('sv-SE', { timeZone: timezone || 'Asia/Ho_Chi_Minh' }); }
  catch { return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); }
}

/** Thứ Hai = 1 … Chủ nhật = 7, giống API. */
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** Thứ Hai tới Chủ nhật của tuần chứa `today`. */
export function weekOf(today: string): string[] {
  const start = new Date(`${today}T00:00:00Z`).getTime() - (weekday(today) - 1) * 86_400_000;
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

/** Tháng chứa `today`, xếp thành các hàng Thứ Hai–Chủ nhật; ô ngoài tháng là `null`. */
export function monthWeeks(today: string): (string | null)[][] {
  const [year, month] = today.split('-').map(Number);
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array<null>(weekday(`${today.slice(0, 8)}01`) - 1).fill(null),
    ...Array.from({ length: count }, (_, i) => `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Backend nhận đánh dấu ngày này không: đúng lịch, không ở tương lai, không trước ngày tạo. Ngày đã đánh dấu luôn bỏ được. */
export function canTick(habit: Habit, date: string, today: string): boolean {
  if (date > today) return false;
  if (habit.completedDates.includes(date)) return true;
  return (!habit.createdOn || date >= habit.createdOn)
    && (habit.frequencyType !== 'WEEKLY' || (habit.daysOfWeek ?? []).includes(weekday(date)));
}

/** Mọi thói quen; cái đang theo dõi được (thói quen và mục tiêu đều `ACTIVE`) đứng trước. */
export function listHabits(goals: Goal[]): { habit: Habit; trackable: boolean }[] {
  const rows = goals.flatMap((goal) => goal.habits.map((habit) =>
    ({ habit, trackable: goal.status === 'ACTIVE' && habit.status === 'ACTIVE' })));
  return [...rows.filter((row) => row.trackable), ...rows.filter((row) => !row.trackable)];
}

/** Bản sao danh sách với một ngày được đánh dấu hoặc bỏ đánh dấu, để hiện ngay trong lúc lưu. */
export function withTick(goals: Goal[], habitId: string, date: string, done: boolean): Goal[] {
  return goals.map((goal) => ({ ...goal, habits: goal.habits.map((habit) => {
    if (habit.id !== habitId) return habit;
    const rest = habit.completedDates.filter((day) => day !== date);
    return { ...habit, completedDates: done ? [...rest, date] : rest };
  }) }));
}
