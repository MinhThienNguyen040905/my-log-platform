/** Quy tắc thuần của bản nháp: chia nhỏ để lưu và so phiên bản với máy chủ. Không import gì để test chạy được bằng Node. */

/** SecureStore khuyến nghị mỗi giá trị dưới 2048 byte; 500 ký tự × tối đa 4 byte là vừa. */
const CHUNK = /[\s\S]{1,500}/gu;
/** 20.000 ký tự có định dạng nặng vẫn dưới 100.000 ký tự JSON. */
export const MAX_CHUNKS = 200;

/** Chia theo ký tự trọn vẹn (cờ `u`): cắt đôi một emoji thì mỗi nửa lưu xuống sẽ thành ký tự hỏng. */
export function chunkText(raw: string): string[] { return raw.match(CHUNK) ?? []; }

type Versions = { rowVersion: number; contentVersion: number };
/**
 * Bản nháp so với bài trên máy chủ: `current` cùng phiên bản; `touched` chỉ đổi thứ ngoài nội dung (yêu thích) nên
 * lưu tiếp được với phiên bản mới; `edited` nội dung đã được sửa ở nơi khác, người dùng phải chọn.
 */
export function compareVersions(draft: { version?: number; contentVersion?: number }, remote: Versions): 'current' | 'touched' | 'edited' {
  if (draft.version === remote.rowVersion) return 'current';
  return draft.contentVersion !== undefined && draft.contentVersion === remote.contentVersion ? 'touched' : 'edited';
}
