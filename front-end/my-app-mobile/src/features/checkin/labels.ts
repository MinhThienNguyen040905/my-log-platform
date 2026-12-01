import type { CheckinActivity } from './api';

/**
 * Cùng danh mục và nhãn với web (`my-app-web/features/checkin/utils/checkin-activities.ts`, `checkin.activityLabels`)
 * — đây là các mã backend gắn nhãn tiếng Việt trong insight. Đổi một bên thì đổi cả hai.
 */
export const ACTIVITY_LABELS: Record<string, string> = {
  walking: 'Đi bộ', running: 'Chạy bộ', exercise: 'Tập thể dục', stretching: 'Giãn cơ', meditation: 'Thiền',
  reading: 'Đọc sách', studying: 'Học tập', journaling: 'Viết nhật ký', cooking: 'Nấu ăn', housework: 'Việc nhà',
  'family-time': 'Bên gia đình', social: 'Gặp bạn bè', 'eating-out': 'Đi ăn ngoài', nap: 'Ngủ trưa',
  meeting: 'Nhiều cuộc họp', 'work-overtime': 'Làm thêm giờ',
};
export const ACTIVITY_CODES = Object.keys(ACTIVITY_LABELS);
export const ACTIVITY_MAX = 20;
export const NOTE_MAX = 4000;

/** Mặc định như web (`DailyCheckinCard`). */
export const DEFAULTS = { stress: 5, energy: 5, sleepHours: 7 } as const;

/** Điểm 1–10, tối đa 1 chữ số thập phân. */
export const roundScore = (value: number) => Math.min(10, Math.max(1, Math.round(value * 10) / 10));

/** Danh mục cộng các mã đã lưu từ client khác, để không làm mất chúng. */
export function activityChoices(existing: readonly CheckinActivity[]): string[] {
  return [...ACTIVITY_CODES, ...existing.map((activity) => activity.code).filter((code) => !ACTIVITY_CODES.includes(code))];
}

/** Hoạt động gửi đi: giữ thời lượng/cường độ đã lưu với mã vẫn được chọn; không chọn là xóa. */
export function activitiesForSave(selected: readonly string[], existing: readonly CheckinActivity[]): CheckinActivity[] {
  const byCode = new Map(existing.map((activity) => [activity.code, activity]));
  return Array.from(new Set(selected)).slice(0, ACTIVITY_MAX)
    .map((code) => byCode.get(code) ?? { code, durationMinutes: null, intensity: null });
}

/** Ngày theo múi giờ của hồ sơ (`YYYY-MM-DD`). */
export function todayIn(timezone: string) {
  try { return new Date().toLocaleDateString('sv-SE', { timeZone: timezone }); }
  catch { return new Date().toLocaleDateString('sv-SE'); }
}
