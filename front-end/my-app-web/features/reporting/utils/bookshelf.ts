import type { Report } from '../api/reports';

export type ShelfUnit = 'quarter' | 'month';
export type Shelf = { key: string; year: number; index: number; reports: Report[] };

const COVER_COUNT = 6;
const WEEK_MS = 7 * 86_400_000;

const split = (iso: string) => {
  const [year, month] = iso.split('-').map(Number);
  return { year, month };
};

/** A week belongs to the quarter or month of its first day. */
export function shelfKey(report: Report, unit: ShelfUnit): string {
  const { year, month } = split(report.from);
  return unit === 'quarter' ? `${year}-Q${Math.ceil(month / 3)}` : `${year}-${String(month).padStart(2, '0')}`;
}

/** Shelves in the order of `reports` (newest first). Periods without a report simply do not appear. */
export function groupShelves(reports: Report[], unit: ShelfUnit): Shelf[] {
  const shelves = new Map<string, Shelf>();
  for (const report of reports) {
    const key = shelfKey(report, unit);
    const { year, month } = split(report.from);
    const shelf = shelves.get(key) ?? { key, year, index: unit === 'quarter' ? Math.ceil(month / 3) : month, reports: [] };
    shelf.reports.push(report);
    shelves.set(key, shelf);
  }
  return [...shelves.values()];
}

/** Decorative cover, stable for a given week. The newest book is always lime. Says nothing about the week itself. */
export function bookCover(report: Report, newest: boolean): { background: string; color: string } {
  if (newest) return { background: 'var(--color-primary-container)', color: '#111111' };
  const week = Math.floor(Date.parse(`${report.from}T00:00:00Z`) / WEEK_MS);
  const cover = (((week % COVER_COUNT) + COVER_COUNT) % COVER_COUNT) + 1;
  return { background: `var(--theme-book-${cover})`, color: `var(--theme-on-book-${cover})` };
}

/** Thickness follows the number of journal days; height only varies so the shelf looks hand-filled. */
export function bookSize(report: Report): { weight: number; height: number } {
  const days = Number(report.metrics?.journalDays);
  return {
    weight: 44 + (Number.isFinite(days) ? Math.min(7, Math.max(0, days)) * 2 : 0),
    height: 154 + (Number(report.from.slice(8)) * 7) % 34,
  };
}

const BOOK_GAP = 5;
/** Books share the shelf width by thickness, up to this many pixels per unit of weight. */
const MAX_SCALE = 1.4;

/** Flex sizes that let a full quarter shrink to fit and a short one stay book-sized. */
export function shelfFlex(weights: number[]): { flex: string; maxWidth: number } {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return { flex: `${total} 1 0`, maxWidth: Math.max(72, total * MAX_SCALE + BOOK_GAP * (weights.length - 1)) };
}

/** "14–20" for the spine; the month is written above the books. */
export function spineLabel(report: Report): string {
  return `${Number(report.from.slice(8))}–${Number(report.to.slice(8))}`;
}

export type DailyPoint = { date: string; mood: number | null; stress: number | null };

/** One point per day of the period, so days without data stay visible as gaps. */
export function dailyPoints(report: Report): DailyPoint[] {
  const value = (date: string, metric: string) => report.evidence.find((item) => item.date === date && item.metric === metric)?.value ?? null;
  const points: DailyPoint[] = [];
  const end = Date.parse(`${report.to}T00:00:00Z`);
  for (let day = Date.parse(`${report.from}T00:00:00Z`); day <= end && points.length < 31; day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    points.push({ date, mood: value(date, 'MOOD_SCORE'), stress: value(date, 'STRESS_SCORE') });
  }
  return points;
}
