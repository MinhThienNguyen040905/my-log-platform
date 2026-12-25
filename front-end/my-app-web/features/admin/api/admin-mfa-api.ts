import { ApiError, apiJson, apiJsonBody } from '@/lib/api/client';

const post = <T>(path: string, body: unknown) => apiJson<T>(`me/admin-mfa${path}`, { method: 'POST', ...apiJsonBody(body) });

export interface AdminMfaSecret { secret: string; otpauthUri: string }
export interface AdminMfaVerification { verifiedUntil: string; recoveryCodesLeft: number }

/** `password` for the first setup (none for Google accounts), `code` from the current phone to change it. */
export const startAdminMfaSetup = (proof: { password?: string; code?: string }) => post<AdminMfaSecret>('/setup', proof);

export const confirmAdminMfaSetup = async (code: string) =>
  (await post<{ recoveryCodes: string[] }>('/setup:confirm', { code })).recoveryCodes;

export const verifyAdminMfa = (proof: { code: string } | { recoveryCode: string }) => post<AdminMfaVerification>(':verify', proof);

export const regenerateAdminRecoveryCodes = async (code: string) =>
  (await post<{ recoveryCodes: string[] }>('/recovery-codes:regenerate', { code })).recoveryCodes;

const MESSAGES: Record<string, string> = {
  MFA_CODE_INVALID: 'Mã không đúng, đã hết hạn hoặc đã dùng rồi. Hãy đợi ứng dụng hiện mã mới rồi nhập lại.',
  PASSWORD_INCORRECT: 'Mật khẩu không đúng.',
  RECENT_LOGIN_REQUIRED: 'Hãy đăng xuất, đăng nhập lại bằng Google, rồi quay lại đây trong vòng 10 phút.',
};

export function adminMfaError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Không thể kết nối. Vui lòng thử lại.';
  if (error.status === 429) return 'Bạn đã nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.';
  return MESSAGES[error.message] ?? error.message;
}
