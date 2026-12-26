import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ApiError, apiRequest, jsonBody } from '@/lib/api/client';

export type DataExport = { id: string; format: 'CSV' | 'PDF'; status: string;
  createdAt: string; completedAt: string | null; expiresAt: string | null };
type DownloadGrant = { url: string; expiresAt: string };
const webIds = new Map<string, string>();
function exportKey(userId: string) { return `mylog.export.${userId}`; }
export async function rememberExport(userId: string, id: string) {
  if (Platform.OS === 'web') webIds.set(userId, id);
  else await SecureStore.setItemAsync(exportKey(userId), id);
}
export async function lastExportId(userId: string): Promise<string | null> {
  return Platform.OS === 'web' ? webIds.get(userId) ?? null : SecureStore.getItemAsync(exportKey(userId));
}
export async function forgetExport(userId: string) {
  if (Platform.OS === 'web') webIds.delete(userId);
  else await SecureStore.deleteItemAsync(exportKey(userId));
}

/** Hết hạn theo giờ máy chủ báo, kể cả khi trạng thái chưa kịp cập nhật. */
export function exportStage(item: DataExport, now = Date.now()): 'working' | 'ready' | 'failed' | 'expired' {
  if (item.status === 'FAILED') return 'failed';
  if (item.status === 'EXPIRED' || (item.expiresAt && Date.parse(item.expiresAt) <= now)) return 'expired';
  return item.status === 'READY' ? 'ready' : 'working';
}
export function exportErrorMessage(cause: unknown, step: 'create' | 'check' | 'download'): string {
  if (cause instanceof ApiError) {
    if (cause.detail === 'RECENT_LOGIN_REQUIRED') return 'Vì lý do an toàn, hãy đăng xuất, đăng nhập lại bằng Google rồi tải trong vòng 10 phút. Bản xuất này vẫn được giữ.';
    if (cause.detail === 'PASSWORD_INCORRECT') return 'Mật khẩu không đúng.';
    if (step === 'download' && cause.status === 429) return 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.';
    if (step === 'create' && cause.status === 409) return 'Bạn đang có một bản xuất tạo từ nơi khác. Hãy tải bản đó ở nơi đã tạo, hoặc thử lại sau 24 giờ.';
    if (step === 'create' && cause.status === 429) return 'Bạn chỉ tạo được 3 bản xuất trong 24 giờ. Vui lòng thử lại sau.';
    if (cause.status === 404) return 'Bản xuất này không còn nữa. Hãy tạo bản mới.';
  }
  return cause instanceof Error ? cause.message : 'Chưa xuất được dữ liệu. Vui lòng thử lại.';
}

export async function requestExport(format: 'CSV' | 'PDF'): Promise<DataExport> {
  return (await apiRequest('/exports', { method: 'POST', ...jsonBody({ format }) })).json() as Promise<DataExport>;
}
export async function getExport(id: string): Promise<DataExport> {
  return (await apiRequest(`/exports/${encodeURIComponent(id)}`)).json() as Promise<DataExport>;
}
/** `password` là `null` với tài khoản chỉ Google: máy chủ xét lần đăng nhập gần nhất thay cho mật khẩu. */
export async function downloadExport(item: DataExport, password: string | null) {
  const grant = await (await apiRequest(`/exports/${encodeURIComponent(item.id)}:authorize-download`,
    { method: 'POST', ...jsonBody(password ? { password } : {}) })).json() as DownloadGrant;
  const expected = `/api/v1/exports/${encodeURIComponent(item.id)}/file`;
  const signed = new URL(grant.url, 'https://mylog.invalid');
  if (signed.pathname !== expected || !signed.searchParams.has('expires') || !signed.searchParams.has('signature')) {
    throw new Error('Đường dẫn tải không hợp lệ.');
  }
  const response = await apiRequest(`/exports/${encodeURIComponent(item.id)}/file${signed.search}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const name = `mylog-export-${item.id}.${item.format.toLowerCase()}`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type: item.format === 'PDF' ? 'application/pdf' : 'text/csv' }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const [{ File, Paths }, Sharing] = await Promise.all([import('expo-file-system'), import('expo-sharing')]);
  if (!await Sharing.isAvailableAsync()) throw new Error('Thiết bị chưa hỗ trợ chia sẻ tệp.');
  const file = new File(Paths.cache, name);
  try { file.create({ overwrite: true }); file.write(bytes); await Sharing.shareAsync(file.uri,
    { mimeType: item.format === 'PDF' ? 'application/pdf' : 'text/csv', dialogTitle: 'Lưu bản xuất MyLog' }); }
  finally { if (file.exists) file.delete(); }
}
