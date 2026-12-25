export type OpenChoice = 'month' | 'halfYear' | 'year' | 'date' | 'anytime';
export const OPEN_CHOICES: OpenChoice[] = ['month', 'halfYear', 'year', 'date', 'anytime'];
export const MAX_YEARS_AHEAD = 10;

/** Today as YYYY-MM-DD in the profile's timezone, the same day the backend compares with. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Adds calendar months; 31 January + 1 month is the last day of February. */
export function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The chosen date, null for "any time", undefined while a custom date is missing or out of range. */
export function resolveOpenOn(choice: OpenChoice, customDate: string, today: string): string | null | undefined {
  if (choice === 'anytime') return null;
  if (choice === 'month') return addMonths(today, 1);
  if (choice === 'halfYear') return addMonths(today, 6);
  if (choice === 'year') return addMonths(today, 12);
  return customDate > today && customDate <= addMonths(today, MAX_YEARS_AHEAD * 12) ? customDate : undefined;
}
