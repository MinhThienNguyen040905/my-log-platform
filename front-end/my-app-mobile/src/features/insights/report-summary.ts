import type { Report } from '@/features/overview/api';

/** Logic hiển thị báo cáo, giữ khớp `my-app-web/features/reporting/utils/report-highlights.ts`. */
export type Trend = 'up' | 'down' | 'same';
export type MetricComparison = { current: number | null; previous: number | null; trend: Trend | null };
export type HighlightDay = { kind: 'best' | 'lowest'; date: string; mood: number; entryId: string | null; title: string | null };
export type CodeChange = { code: string; count: number; previousCount: number };

const asNumber = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** Kỳ này so với kỳ trước cho một chỉ số trung bình; chênh nhỏ hơn ngưỡng coi như "gần như". */
export function compareMetric(report: Report, key: string, threshold = 0.3): MetricComparison {
  const current = asNumber(report.metrics[key]);
  const previous = asNumber(asRecord(report.metrics.previous)?.[key]);
  if (current === null || previous === null) return { current, previous, trend: null };
  return { current, previous, trend: Math.abs(current - previous) < threshold ? 'same' : current > previous ? 'up' : 'down' };
}

/** Ngày dễ chịu nhất và nặng nề nhất, kèm tiêu đề bài hôm đó (chỉ chủ sở hữu thấy). */
export function highlightDays(report: Report): HighlightDay[] {
  const out: HighlightDay[] = [];
  for (const [kind, key] of [['best', 'bestDay'], ['lowest', 'lowestDay']] as const) {
    const day = asRecord(report.metrics[key]);
    const mood = asNumber(day?.moodScore);
    if (!day || typeof day.date !== 'string' || mood === null) continue;
    const entryId = typeof day.entryId === 'string' ? day.entryId : null;
    out.push({ kind, date: day.date, mood, entryId, title: entryId ? report.entryTitles?.[entryId] ?? null : null });
  }
  return out;
}

export function codeChanges(report: Report, key: 'topEmotions' | 'topTopics'): CodeChange[] {
  const list = Array.isArray(report.metrics[key]) ? report.metrics[key] as unknown[] : [];
  return list.map(asRecord).filter((item): item is Record<string, unknown> => !!item && typeof item.code === 'string')
    .map((item) => ({ code: item.code as string, count: asNumber(item.count) ?? 0, previousCount: asNumber(item.previousCount) ?? 0 }));
}

export function metricNumber(report: Report, key: string): number { return asNumber(report.metrics[key]) ?? 0; }

/** Danh sách trả mọi phiên bản; chỉ hiện bản mới nhất của mỗi kỳ. */
export function latestPerPeriod(reports: Report[]): Report[] {
  const latest = new Map<string, Report>();
  for (const report of reports) {
    const key = `${report.type}|${report.from}|${report.to}`;
    const current = latest.get(key);
    if (!current || (report.version ?? 0) > (current.version ?? 0)) latest.set(key, report);
  }
  return reports.filter((report) => latest.get(`${report.type}|${report.from}|${report.to}`) === report);
}

/** Một bản cho mỗi kỳ, kỳ gần nhất trước. */
export function newestFirst(reports: Report[]): Report[] {
  return latestPerPeriod(reports).sort((a, b) => b.from.localeCompare(a.from));
}

/** First day of the last finished period in the profile timezone (backend remains authoritative). */
export function lastFinishedPeriodStart(type: 'WEEKLY' | 'MONTHLY', today: Date = new Date(), timezone = 'Asia/Ho_Chi_Minh'): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(today);
  const part = (name: string) => Number(parts.find((item) => item.type === name)?.value);
  const date = new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
  if (type === 'MONTHLY') date.setUTCMonth(date.getUTCMonth() - 1, 1);
  else date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) - 7);
  return date.toISOString().slice(0, 10);
}
/** Số có tối đa một chữ số thập phân, dấu phẩy kiểu Việt Nam (spec UC-15 mục 5). */
export function formatScore(value: number | null): string {
  if (value === null) return '–';
  return (Math.round(value * 10) / 10).toString().replace('.', ',');
}
