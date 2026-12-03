import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { ApiError, apiRequest, jsonBody } from '@/lib/api/client';
import type { TipTapNode } from './content';

/** Giới hạn của backend (UC-11): tối đa 20 ảnh mỗi bài, file ≤ 5 MB. */
export const MAX_IMAGES_PER_ENTRY = 20;
/** Cạnh dài tối đa sau khi thu nhỏ: đủ nét trên điện thoại và giữ file dưới 5 MB. */
const MAX_EDGE = 2048;
const ASSET_MARK = '#mylog-asset=';

export type UploadedImage = { id: string; url: string };
export class ImagePickError extends Error {}

/**
 * Editor tentap chỉ giữ `src` của ảnh, nên mã ảnh (`data-asset-id`) được gắn vào phần `#` của `src`.
 * Phần `#` không ảnh hưởng việc tải ảnh; khi lưu, `prepareContent` đọc lại mã từ đây.
 */
export function editorImageSrc(assetId: string, url: string | null | undefined) {
  return `${url || 'about:blank'}${ASSET_MARK}${assetId}`;
}
export function assetIdFromSrc(src: unknown): string | null {
  if (typeof src !== 'string') return null;
  const index = src.lastIndexOf(ASSET_MARK);
  return index < 0 ? null : src.slice(index + ASSET_MARK.length) || null;
}
/** Mã ảnh của một node: thuộc tính từ máy chủ, hoặc phần `#` trong `src` do editor mobile tạo. */
export function imageAssetId(node: TipTapNode): string | null {
  const attr = node.attrs?.['data-asset-id'];
  return typeof attr === 'string' && attr ? attr : assetIdFromSrc(node.attrs?.src);
}
function mapImages(node: TipTapNode, change: (image: TipTapNode) => TipTapNode): TipTapNode {
  if (node.type === 'image') return change(node);
  return node.content ? { ...node, content: node.content.map((child) => mapImages(child, change)) } : node;
}
function collectIds(node: TipTapNode | undefined, ids: string[] = []): string[] {
  if (!node) return ids;
  if (node.type === 'image') { const id = imageAssetId(node); if (id) ids.push(id); }
  (node.content ?? []).forEach((child) => collectIds(child, ids));
  return ids;
}
export function countImages(doc: TipTapNode | null | undefined) { return collectIds(doc ?? undefined).length; }

/** Nội dung từ máy chủ → nội dung cho editor: mỗi ảnh mang mã trong `src`. */
export function toEditorDocument(doc: TipTapNode): TipTapNode {
  return mapImages(doc, (image) => {
    const id = imageAssetId(image);
    const src = typeof image.attrs?.src === 'string' ? image.attrs.src.split(ASSET_MARK)[0] : '';
    return id ? { type: 'image', attrs: { ...textAttrs(image), src: editorImageSrc(id, src) } } : image;
  });
}
/** Giữ mô tả ảnh (web có thể đặt) khi chuyển qua lại giữa máy chủ và editor. */
export function textAttrs(image: TipTapNode): { alt: string; title: string } {
  const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 255) : '');
  return { alt: text(image.attrs?.alt), title: text(image.attrs?.title) };
}

/** URL có chữ ký sống 1 giờ: bản nháp mở lại sau đó cần URL mới để ảnh hiện lại. */
export async function refreshImageUrls(doc: TipTapNode): Promise<TipTapNode> {
  const ids = [...new Set(collectIds(doc))];
  if (!ids.length) return doc;
  const { urls } = await (await apiRequest('/journal-assets/urls', { method: 'POST', ...jsonBody({ assetIds: ids }) }))
    .json() as { urls: Record<string, string> };
  return mapImages(doc, (image) => {
    const id = imageAssetId(image);
    return id ? { type: 'image', attrs: { ...textAttrs(image), src: editorImageSrc(id, urls[id]) } } : image;
  });
}

/** URL có chữ ký mới cho một ảnh (ví dụ khi URL cũ đã hết hạn). */
export async function freshImageUrl(assetId: string): Promise<string> {
  const { url } = await (await apiRequest(`/journal-assets/${encodeURIComponent(assetId)}/url`)).json() as { url: string };
  return url;
}

/** Chọn ảnh từ thư viện hoặc chụp mới; `null` nếu người dùng hủy. */
export async function pickImage(source: 'library' | 'camera'): Promise<string | null> {
  const permission = source === 'camera'
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new ImagePickError(source === 'camera'
      ? 'MyLog chưa được phép dùng máy ảnh. Hãy cấp quyền trong Cài đặt của máy.'
      : 'MyLog chưa được phép đọc ảnh. Hãy cấp quyền trong Cài đặt của máy.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  return result.assets[0].uri;
}

/**
 * Thu nhỏ, chuyển JPEG (bỏ metadata như vị trí chụp) rồi tải lên. Ảnh chưa gắn bài nào bị máy chủ xóa sau 72 giờ.
 */
export async function uploadImage(uri: string): Promise<UploadedImage> {
  const context = ImageManipulator.manipulate(uri);
  const original = await context.renderAsync();
  const scale = Math.min(1, MAX_EDGE / Math.max(original.width, original.height));
  if (scale < 1) context.resize({ width: Math.round(original.width * scale), height: Math.round(original.height * scale) });
  const rendered = scale < 1 ? await context.renderAsync() : original;
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  const form = new FormData();
  // `fetch` của Expo không nhận dạng `{uri, name, type}` cũ của React Native; `File` của expo-file-system
  // cài đặt giao diện Blob nên được gửi thành một phần multipart.
  form.append('file', new File(saved.uri));
  try {
    const asset = await (await apiRequest('/journal-assets/upload', { method: 'POST', body: form })).json() as UploadedImage;
    return { id: asset.id, url: asset.url };
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 400) {
      throw new ApiError(400, cause.detail ?? 'Ảnh không hợp lệ hoặc đã vượt giới hạn tải lên.', cause.detail);
    }
    throw cause;
  }
}
