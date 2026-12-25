export type OpenChoice = 'month' | 'halfYear' | 'year' | 'date' | 'anytime';
export const OPEN_CHOICES: { value: OpenChoice; label: string }[] = [
  { value: 'month', label: '1 tháng nữa' }, { value: 'halfYear', label: '6 tháng nữa' }, { value: 'year', label: '1 năm nữa' },
  { value: 'date', label: 'Chọn ngày' }, { value: 'anytime', label: 'Lúc nào cũng được' },
];
export const MAX_MONTHS_AHEAD = 120;

/** Cộng tháng lịch; 31/1 thêm 1 tháng là ngày cuối tháng 2. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Ngày mở đã chọn; `null` là lúc nào cũng được, `undefined` khi chưa chọn ngày hoặc ngày ngoài khoảng cho phép. */
export function resolveOpenOn(choice: OpenChoice, customDate: string, today: string): string | null | undefined {
  if (choice === 'anytime') return null;
  if (choice === 'month') return addMonths(today, 1);
  if (choice === 'halfYear') return addMonths(today, 6);
  if (choice === 'year') return addMonths(today, 12);
  return customDate > today && customDate <= addMonths(today, MAX_MONTHS_AHEAD) ? customDate : undefined;
}
