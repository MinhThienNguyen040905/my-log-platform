/** Định dạng ngày cho giao diện. Ngày `YYYY-MM-DD` là ngày địa phương của bài, không đổi múi giờ. */
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function toLocalDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Thứ Ba, 25 thg 11" (thêm năm nếu khác năm nay). */
export function formatDay(value: string): string {
  const date = parseLocalDate(value);
  const year = date.getFullYear() === new Date().getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} thg ${date.getMonth() + 1}${year}`;
}

/** "25/11" */
export function formatShortDay(value: string): string {
  const date = parseLocalDate(value);
  return `${date.getDate()}/${date.getMonth() + 1}`;
}

/** "25/11/2026" */
export function formatFullDate(value: string): string {
  return value.split('-').map(Number).reverse().join('/');
}

/** "Tháng 11, 2026" */
export function formatMonth(value: string | Date): string {
  const date = typeof value === 'string' ? parseLocalDate(value) : value;
  return `Tháng ${date.getMonth() + 1}, ${date.getFullYear()}`;
}

export function formatTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
