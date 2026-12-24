/** Number formats of the usage pages. Dates are UTC days, so they are read as plain calendar dates. */
export const formatCount = (value: number) => Math.round(value).toLocaleString('vi-VN');

/** Small costs keep more digits, so that a real cost never reads as zero. */
export const formatUsd = (value: number) =>
  `$${value.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: value > 0 && value < 1 ? 4 : 2 })}`;

export const formatPercent = (part: number, whole: number) =>
  `${(whole > 0 ? (part / whole) * 100 : 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;

export const formatDay = (isoDate: string) => {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
};

export function formatWait(seconds: number): string {
  if (seconds < 60) return 'chưa đến 1 phút';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} phút`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} giờ`;
  return `${Math.floor(seconds / 86_400)} ngày`;
}
