/**
 * Nội dung bài viết dạng TipTap JSON (`contentJson`). Quy tắc khớp backend `TipTapContent` và hàm
 * `prepareContent` của web (`my-app-web/features/journal/api/client.ts`); đổi một bên thì đổi cả ba.
 */
import { imageAssetId, textAttrs } from './images';

export type TipTapMark = { type: string; attrs?: Record<string, unknown> };
export type TipTapNode = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: TipTapMark[]; content?: TipTapNode[] };

const CONTAINERS = new Set(['doc', 'paragraph', 'heading', 'blockquote', 'promptQuestion', 'bulletList', 'orderedList', 'listItem']);
const MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'highlight']);
/** Node mà editor mobile (tentap) không giữ được: sửa bài có các node này sẽ làm mất chúng. */
const NOT_EDITABLE_ON_MOBILE = new Set(['promptQuestion']);

export class UnsupportedContentError extends Error {}

/** Bỏ thuộc tính thừa trước khi gửi; ném lỗi nếu có khối hoặc kiểu chữ backend không nhận. */
export function prepareContent(node: TipTapNode): TipTapNode {
  if (node.type === 'text') {
    if (typeof node.text !== 'string' || node.marks?.some((mark) => !MARKS.has(mark.type))) {
      throw new UnsupportedContentError('Bài viết có kiểu chữ chưa được hỗ trợ.');
    }
    return { type: 'text', text: node.text, ...(node.marks?.length ? { marks: node.marks.map((mark) => ({ type: mark.type })) } : {}) };
  }
  if (node.type === 'hardBreak') return { type: 'hardBreak' };
  if (node.type === 'image') {
    // Giống web: chỉ gửi mã ảnh; máy chủ tự tạo URL có chữ ký khi đọc bài.
    const assetId = imageAssetId(node);
    if (!assetId) throw new UnsupportedContentError('Ảnh chưa tải lên xong hoặc thiếu mã ảnh. Hãy xóa ảnh đó rồi chèn lại.');
    return { type: 'image', attrs: { 'data-asset-id': assetId, ...textAttrs(node), src: '' } };
  }
  if (!node.type || !CONTAINERS.has(node.type)) throw new UnsupportedContentError('Bài viết có khối nội dung chưa được hỗ trợ.');
  if (node.type === 'orderedList' && node.attrs?.start && node.attrs.start !== 1) {
    throw new UnsupportedContentError('Danh sách đánh số bắt đầu khác 1 chưa được hỗ trợ.');
  }
  if (node.type === 'heading' && ![1, 2, 3].includes(node.attrs?.level as number)) {
    throw new UnsupportedContentError('Cấp tiêu đề chưa được hỗ trợ.');
  }
  const attrs = node.type === 'heading' ? { attrs: { level: node.attrs?.level } } : {};
  return { type: node.type, ...attrs, ...(node.content?.length ? { content: node.content.map(prepareContent) } : {}) };
}

/** Dấu nhận biết nội dung, bỏ qua khác biệt không phải do người viết (thuộc tính editor tự thêm, URL ảnh, dòng trống cuối bài). */
export function contentMark(doc: TipTapNode | null | undefined): string {
  if (!doc) return '[]';
  let clean = doc;
  try { clean = prepareContent(doc); } catch { /* Nội dung lạ: so nguyên bản. */ }
  const blocks = [...(clean.content ?? [])];
  while (blocks.length && blocks[blocks.length - 1].type === 'paragraph' && !blocks[blocks.length - 1].content?.length) blocks.pop();
  return JSON.stringify(blocks);
}

function some(node: TipTapNode | undefined, test: (node: TipTapNode) => boolean): boolean {
  if (!node || typeof node !== 'object') return false;
  return test(node) || (node.content ?? []).some((child) => some(child, test));
}

/** Lý do không cho sửa bài trên mobile (câu gợi mở của companion), hoặc `null` nếu sửa được. */
export function mobileEditBlocker(doc: unknown): string | null {
  const node = doc as TipTapNode | undefined;
  if (some(node, (item) => !!item.type && NOT_EDITABLE_ON_MOBILE.has(item.type))) {
    return 'Bài này có câu gợi mở của trợ lý. Hãy sửa trên web để không mất nội dung đó.';
  }
  return null;
}

/** Bài chỉ có đoạn văn bản thuần (không định dạng): ô viết văn bản thuần sửa được mà không mất gì. */
export function isPlainDocument(doc: unknown): boolean {
  return !some(doc as TipTapNode | undefined, (item) =>
    !['doc', 'paragraph', 'text'].includes(item.type ?? '') || !!item.marks?.length);
}
