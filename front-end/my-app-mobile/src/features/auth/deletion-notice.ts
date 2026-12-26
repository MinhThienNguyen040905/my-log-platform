/**
 * Ngày xóa tài khoản, chuyển từ Cài đặt sang màn đăng nhập sau khi tài khoản đóng (spec UC-23). Chỉ giữ trong bộ nhớ:
 * mở lại app thì mất, nhưng email xác nhận cũng ghi ngày này.
 */
let scheduledFor = '';
export function rememberDeletionNotice(value: string) { scheduledFor = value; }
export function clearDeletionNotice() { scheduledFor = ''; }

/** Câu hiện ở màn đăng nhập, theo giờ của máy; `null` khi không có gì để báo. */
export function readDeletionNotice(now = Date.now()): string | null {
  const at = new Date(scheduledFor);
  if (!(at.getTime() > now)) return null;
  const two = (value: number) => String(value).padStart(2, '0');
  return `Tài khoản của bạn đã đóng và sẽ bị xóa vĩnh viễn vào ${two(at.getHours())}:${two(at.getMinutes())} ngày `
    + `${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}. Muốn giữ lại, hãy đăng nhập trước lúc đó.`;
}

/** Cụm từ xác nhận; bàn phím tiếng Việt có thể đặt dấu kiểu "XOÁ" hoặc "XÓA". */
export const DELETE_PHRASE = 'XÓA TÀI KHOẢN';
export function isDeletePhrase(typed: string): boolean {
  return typed.normalize('NFC').trim().toUpperCase().replace('XOÁ', 'XÓA') === DELETE_PHRASE;
}
