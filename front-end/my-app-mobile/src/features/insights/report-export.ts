import { Platform } from 'react-native';
import type { Report } from '@/features/overview/api';
import { formatShortDay } from '@/lib/date';
import { codeChanges, compareMetric, formatScore, highlightDays, metricNumber } from './report-summary';

/**
 * Xuất một bản nhìn lại ra CSV hoặc PDF rồi mở bảng chia sẻ của hệ điều hành (spec UC-15). Tệp chỉ tạo trên máy,
 * trong thư mục cache, và bị xóa ngay sau khi chia sẻ xong; không gửi đi đâu nếu người dùng không chọn.
 */

const EMOTIONS: Record<string, string> = { JOY: 'Vui vẻ', CALM: 'Bình yên', HOPE: 'Hy vọng', SADNESS: 'Buồn', ANXIETY: 'Lo lắng',
  ANGER: 'Bực bội', FEAR: 'Sợ hãi' };
const TOPICS: Record<string, string> = { WORK: 'Công việc', RELATIONSHIPS: 'Các mối quan hệ', HEALTH: 'Sức khỏe', SLEEP: 'Giấc ngủ',
  SELF_CARE: 'Chăm sóc bản thân', OTHER: 'Khác' };

/** Giống `csvCell` của web: một dòng, chặn công thức bảng tính (`=`, `+`, `-`, `@`). */
function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const safe = text.replace(/[\r\n]+/g, ' ');
  const protectedValue = /^\s*[=+\-@]/.test(safe) ? `'${safe}` : safe;
  return `"${protectedValue.replace(/"/g, '""')}"`;
}

/** Cùng cột với `downloadReportCsv` của web. */
export function reportCsv(report: Report): string {
  const rows: unknown[][] = [
    ['Trường', 'Giá trị'],
    ['Loại báo cáo', report.type],
    ['Từ ngày', report.from],
    ['Đến ngày', report.to],
    ['Múi giờ', report.timezone ?? ''],
    ['Cỡ mẫu', report.sampleSize],
    ['Nội dung', report.narrative],
    ...Object.entries(report.metrics).map(([key, value]) => [key, value]),
    [],
    ['Ngày', 'Nguồn', 'Chỉ số', 'Giá trị'],
    ...(report.evidence ?? []).map((item) => [item.date, item.source, item.metric, item.value]),
  ];
  return `﻿${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Bản in của báo cáo, cùng nội dung với `ReportContent` (màn chi tiết). */
export function reportHtml(report: Report): string {
  const monthly = report.type === 'MONTHLY';
  const prev = monthly ? 'tháng trước' : 'tuần trước';
  const metric = (label: string, key: string, suffix: string, threshold?: number, divisor = 1) => {
    const c = compareMetric(report, key, threshold);
    const shown = (value: number | null) => formatScore(value === null ? null : value / divisor);
    const compare = c.trend === null ? '' : c.trend === 'same' ? `gần như ${prev}` : `${prev} ${shown(c.previous)}${suffix}`;
    return `<td><div class="label">${label}</div><div class="value">${c.current === null ? 'Chưa có dữ liệu'
      : `${shown(c.current)}${suffix}`}</div><div class="muted">${escapeHtml(compare)}</div></td>`;
  };
  const highlights = highlightDays(report).map((day) => `<li><b>${day.kind === 'best' ? 'Ngày dễ chịu nhất' : 'Ngày nặng nề nhất'}:</b> ${
    formatShortDay(day.date)} · tâm trạng ${formatScore(day.mood)}/10${day.title ? ` · "${escapeHtml(day.title)}"` : ''}</li>`).join('');
  const codes = (key: 'topEmotions' | 'topTopics', labels: Record<string, string>) => codeChanges(report, key)
    .map((item) => `<li>${escapeHtml(labels[item.code] ?? item.code)} × ${item.count} <span class="muted">(${prev}: ${item.previousCount})</span></li>`)
    .join('');
  const emotions = codes('topEmotions', EMOTIONS);
  const topics = codes('topTopics', TOPICS);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,"Segoe UI",sans-serif;color:#111;padding:32px;line-height:1.5}
    h1{font-size:24px;margin:0} h2{font-size:17px;margin:24px 0 8px} .muted{color:#5f5f5f;font-size:12px}
    .summary{border:2px solid #111;border-radius:12px;padding:16px;background:#F4EDE1;font-size:15px}
    table{width:100%;border-collapse:separate;border-spacing:8px} td{border:1.5px solid #111;border-radius:10px;padding:10px;vertical-align:top}
    .label{font-size:12px;color:#5f5f5f} .value{font-size:18px;font-weight:800} ul{padding-left:20px;margin:4px 0}
  </style></head><body>
    <h1>${monthly ? 'Nhìn lại tháng qua cùng MyLog' : 'Nhìn lại tuần qua cùng MyLog'}</h1>
    <p class="muted">${formatShortDay(report.from)} – ${formatShortDay(report.to)} · Cỡ mẫu: ${report.sampleSize} ngày${
      report.version > 1 ? ` · phiên bản ${report.version}` : ''}</p>
    ${report.narrative ? `<div class="summary">${escapeHtml(report.narrative)}${report.generatedBy === 'AI_ASSISTED'
      ? '<div class="muted">Lời tóm tắt được AI diễn đạt lại từ các số liệu bên dưới.</div>' : ''}</div>` : ''}
    <h2>${monthly ? 'Tháng của bạn' : 'Tuần của bạn'}</h2>
    <table><tr>${metric('Tâm trạng TB', 'averageMood', '/10')}${metric('Stress TB', 'averageStress', '/10')}</tr>
      <tr>${metric('Năng lượng TB', 'averageEnergy', '/10')}${metric('Giấc ngủ TB', 'averageSleepMinutes', ' giờ', 15, 60)}</tr></table>
    <p class="muted">Viết nhật ký ${metricNumber(report, 'journalDays')}/${metricNumber(report, 'periodDays')} ngày · chuỗi dài nhất ${
      metricNumber(report, 'longestJournalStreak')} ngày</p>
    ${highlights ? `<h2>Ngày nổi bật</h2><ul>${highlights}</ul>` : ''}
    ${emotions ? `<h2>Sắc thái trong bài viết</h2><ul>${emotions}</ul>` : ''}
    ${topics ? `<h2>Chủ đề bạn viết</h2><ul>${topics}</ul>` : ''}
    <p class="muted">Các chỉ số mô tả dữ liệu đã ghi nhận; không dùng để chẩn đoán.</p>
  </body></html>`;
}

const fileName = (report: Report, extension: string) =>
  `mylog-bao-cao-${report.type === 'MONTHLY' ? 'thang' : 'tuan'}-${report.from}-${report.to}.${extension}`;

async function shareFile(write: (file: import('expo-file-system').File) => void, name: string, mimeType: string) {
  const [{ File, Paths }, Sharing] = await Promise.all([import('expo-file-system'), import('expo-sharing')]);
  if (!await Sharing.isAvailableAsync()) throw new Error('Thiết bị chưa hỗ trợ chia sẻ tệp.');
  const file = new File(Paths.cache, name);
  try {
    file.create({ overwrite: true }); write(file);
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Lưu bản nhìn lại MyLog' });
  } finally { if (file.exists) file.delete(); }
}

export async function shareReportCsv(report: Report) {
  const csv = reportCsv(report);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = fileName(report, 'csv'); link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  await shareFile((file) => file.write(csv), fileName(report, 'csv'), 'text/csv');
}

export async function shareReportPdf(report: Report) {
  const Print = await import('expo-print');
  // Trên web, expo-print mở hộp thoại in của trình duyệt (ở đó người dùng chọn "Lưu thành PDF").
  if (Platform.OS === 'web') { await Print.printAsync({ html: reportHtml(report) }); return; }
  const { uri } = await Print.printToFileAsync({ html: reportHtml(report) });
  const { File } = await import('expo-file-system');
  const printed = new File(uri);
  try { await shareFile((file) => file.write(printed.bytesSync()), fileName(report, 'pdf'), 'application/pdf'); }
  finally { if (printed.exists) printed.delete(); }
}
