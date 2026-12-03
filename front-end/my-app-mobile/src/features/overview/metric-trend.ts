import { parseLocalDate, toLocalDate } from '@/lib/date';
import type { DailyMetric, Dashboard } from './api';

/** Giữ khớp `my-app-web/features/dashboard/utils/metric-trend.ts`. */
export type MetricKey = 'moodScore' | 'stressScore' | 'energyScore' | 'sleepMinutes';
export type MetricTrend = {
  current: number | null;
  previous: number | null;
  /** null khi một trong hai khoảng có quá ít ngày để so. */
  direction: 'up' | 'down' | 'same' | null;
  /** Thay đổi có tốt cho người dùng không (stress giảm là tốt). */
  good: boolean | null;
};

/** Số ngày có giá trị cần có ở mỗi khoảng trước khi hiện so sánh. */
export const MIN_DAYS_TO_COMPARE = 3;
/** Chênh nhỏ hơn ngưỡng coi như "gần như" (điểm 1–10; giấc ngủ tính bằng phút). */
const SAME_WITHIN: Record<MetricKey, number> = { moodScore: 0.3, stressScore: 0.3, energyScore: 0.3, sleepMinutes: 15 };
const LOWER_IS_BETTER: Record<MetricKey, boolean> = { moodScore: false, stressScore: true, energyScore: false, sleepMinutes: false };

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

export function average(days: DailyMetric[], key: MetricKey): { value: number | null; count: number } {
  const values = days.map((day) => day[key]).filter((value): value is number => value !== null);
  return { value: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null, count: values.length };
}

/** Trung bình `windowDays` ngày gần nhất (kết thúc ở `to`) so với khoảng ngay trước đó; timeline cần phủ cả hai (90 ngày). */
export function metricTrend(timeline: DailyMetric[], to: string, key: MetricKey, windowDays = 30): MetricTrend {
  const end = dayNumber(to);
  const inWindow = (day: DailyMetric, start: number, stop: number) => {
    const n = dayNumber(day.date);
    return n > start && n <= stop;
  };
  const current = average(timeline.filter((day) => inWindow(day, end - windowDays, end)), key);
  const previous = average(timeline.filter((day) => inWindow(day, end - 2 * windowDays, end - windowDays)), key);
  if (current.count < MIN_DAYS_TO_COMPARE || previous.count < MIN_DAYS_TO_COMPARE || current.value === null || previous.value === null) {
    return { current: current.value, previous: previous.value, direction: null, good: null };
  }
  const delta = current.value - previous.value;
  if (Math.abs(delta) < SAME_WITHIN[key]) return { current: current.value, previous: previous.value, direction: 'same', good: null };
  const direction = delta > 0 ? 'up' : 'down';
  return { current: current.value, previous: previous.value, direction, good: (direction === 'down') === LOWER_IS_BETTER[key] };
}

/** Trung bình trượt trên `size` điểm gần nhất có giá trị; null cho tới khi có điểm đầu tiên. */
export function movingAverage(values: (number | null)[], size = 7): (number | null)[] {
  return values.map((_, index) => {
    const window = values.slice(Math.max(0, index - size + 1), index + 1).filter((value): value is number => value !== null);
    return values[index] === null && window.length === 0 ? null : window.length ? window.reduce((s, v) => s + v, 0) / window.length : null;
  });
}

/** Backend chỉ trả ngày có dữ liệu; dựng đủ từng ngày trong khoảng để trục thời gian đúng. */
export function denseDays(data: Dashboard): DailyMetric[] {
  const byDate = new Map(data.timeline.map((day) => [day.date, day]));
  const days: DailyMetric[] = [];
  for (let date = parseLocalDate(data.from), end = parseLocalDate(data.to); date <= end; date.setDate(date.getDate() + 1)) {
    const key = toLocalDate(date);
    days.push(byDate.get(key) ?? { date: key, source: null, journalCount: 0, moodScore: null, stressScore: null, energyScore: null,
      sleepMinutes: null });
  }
  return days;
}
