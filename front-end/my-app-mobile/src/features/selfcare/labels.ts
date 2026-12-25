import type { HabitInput } from './api';

export const GOAL_CATEGORIES = {
  CUSTOM: 'Tự đặt', SLEEP: 'Giấc ngủ', MINDFULNESS: 'Tĩnh tâm', EXERCISE: 'Vận động', SOCIAL: 'Kết nối',
} as const;
export type GoalCategory = keyof typeof GOAL_CATEGORIES;
export const categoryLabel = (code: string) => GOAL_CATEGORIES[code as GoalCategory] ?? code;

export const GOAL_STATUSES: Record<string, string> = {
  ACTIVE: 'Đang thực hiện', PAUSED: 'Tạm dừng', COMPLETED: 'Đã đạt', ARCHIVED: 'Lưu trữ',
};
export const HABIT_STATUSES: Record<string, string> = { ACTIVE: 'Đang theo dõi', PAUSED: 'Tạm dừng', ARCHIVED: 'Lưu trữ' };
/** Gợi ý khi chưa có thói quen nào, giống web. */
export const HABIT_STARTERS = ['Tập thể dục', 'Uống đủ nước', 'Học tập / Làm việc hiệu quả', 'Ăn uống lành mạnh'];

export const UNITS: Record<string, string> = { minutes: 'phút', times: 'lần', sessions: 'buổi', pages: 'trang', steps: 'bước', glasses: 'cốc' };
export const unitLabel = (code: string) => UNITS[code] ?? code;

/** Thứ Hai = 1 … Chủ nhật = 7, giống backend. */
export const WEEKDAYS: { value: number; short: string }[] = [
  { value: 1, short: 'T2' }, { value: 2, short: 'T3' }, { value: 3, short: 'T4' }, { value: 4, short: 'T5' },
  { value: 5, short: 'T6' }, { value: 6, short: 'T7' }, { value: 7, short: 'CN' },
];

/** Mẫu thói quen theo danh mục đã duyệt của companion (spec 10-companion mục 3). */
export const HABIT_TEMPLATES: { code: string; input: HabitInput }[] = [
  { code: 'EVENING_BREATHING', input: { title: 'Thở sâu 2 phút mỗi tối', targetValue: 2, unit: 'minutes', frequencyType: 'DAILY', toolCode: 'BREATHING_2MIN' } },
  { code: 'CALM_AUDIO_PAUSE', input: { title: 'Nghe âm thanh dịu 5 phút', targetValue: 5, unit: 'minutes', frequencyType: 'DAILY', toolCode: 'AMBIENT' } },
  { code: 'GENTLE_WALK', input: { title: 'Đi bộ thư giãn 15 phút', targetValue: 15, unit: 'minutes', frequencyType: 'DAILY' } },
  { code: 'SLEEP_BEFORE_23H', input: { title: 'Lên giường trước 23h', targetValue: 1, unit: 'times', frequencyType: 'DAILY' } },
];
