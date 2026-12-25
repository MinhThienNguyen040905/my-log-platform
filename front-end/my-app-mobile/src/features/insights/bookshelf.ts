import type { Report } from '@/features/overview/api';

/** Logic kệ sách tuần, giữ khớp `my-app-web/features/reporting/utils/bookshelf.ts`. */
export type ShelfMonth = { key: string; year: number; month: number; reports: Report[] };

const COVER_COUNT = 6;
const WEEK_MS = 7 * 86_400_000;

/** Gom theo tháng của ngày đầu tuần, giữ thứ tự của `reports` (mới nhất trước). */
export function groupByMonth(reports: Report[]): ShelfMonth[] {
  const months = new Map<string, ShelfMonth>();
  for (const report of reports) {
    const key = report.from.slice(0, 7);
    const month = months.get(key) ?? { key, year: Number(key.slice(0, 4)), month: Number(key.slice(5)), reports: [] };
    month.reports.push(report);
    months.set(key, month);
  }
  return [...months.values()];
}

/** Vị trí màu gáy trong `covers` của theme, cố định cho mỗi tuần. Chỉ để trang trí, không nói tuần tốt hay xấu. */
export function coverIndex(from: string): number {
  const week = Math.floor(Date.parse(`${from}T00:00:00Z`) / WEEK_MS);
  return ((week % COVER_COUNT) + COVER_COUNT) % COVER_COUNT;
}

/** Độ dày theo số ngày viết; chiều cao chỉ thay đổi để kệ trông như tự xếp. */
export function bookSize(report: Report): { width: number; height: number } {
  const days = Number(report.metrics?.journalDays);
  return {
    width: 44 + (Number.isFinite(days) ? Math.min(7, Math.max(0, days)) : 0),
    height: 140 + (Number(report.from.slice(8)) * 7) % 34,
  };
}

/** "14–20"; tên tháng đã ghi phía trên các cuốn. */
export function spineLabel(report: Report): string {
  return `${Number(report.from.slice(8))}–${Number(report.to.slice(8))}`;
}

/** Hai kỳ liền kề trong danh sách mới nhất trước. */
export function neighbours(reports: Report[], id: string): { older?: string; newer?: string } {
  const index = reports.findIndex((report) => report.id === id);
  return index < 0 ? {} : { older: reports[index + 1]?.id, newer: reports[index - 1]?.id };
}
