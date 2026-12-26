import { ApiError, apiRequest, jsonBody } from '@/lib/api/client';

export type Profile = { userId: string; displayName: string | null; penName: string | null;
  onboardingGoals: string[]; timezone: string; locale: string; onboardingCompletedAt: string | null; version: number;
  /** Linh vật: `sprout` | `cat` | `coffee` | `console` | `off` (spec UC-04). */
  mascot?: string | null;
  /** Màu giao diện: `paper` | `moss` | `night`; backend cũ không trả thì coi là `paper`. */
  theme?: string | null;
  /** `false` với tài khoản chỉ đăng nhập Google (không có mật khẩu). */
  canChangePassword?: boolean;
  email?: string | null;
  /** Signed authenticated Cloudinary URL; legacy JPEG data URLs remain readable. */
  avatarUrl?: string | null;
  /** Gói đang hiệu lực (spec UC-30); backend cũ không trả thì coi là FREE. Hiện chỉ là nhãn. */
  plan?: 'FREE' | 'PRO';
  /** Chỉ có khi đang Pro có thời hạn. */
  planExpiresAt?: string | null;
  /** Backend có bật xóa tài khoản không (spec UC-23); backend cũ không trả thì coi là tắt. */
  accountDeletionEnabled?: boolean };
export type Consent = { type: string; documentVersion: string; granted: boolean; decidedAt: string };

export async function getProfile(): Promise<Profile> {
  return (await apiRequest('/me')).json() as Promise<Profile>;
}
export async function updateProfile(profile: Profile, changes: Partial<Pick<Profile, 'displayName' | 'penName' | 'onboardingGoals' | 'timezone' | 'locale' | 'mascot' | 'theme'>>): Promise<Profile> {
  return (await apiRequest('/me', { method: 'PATCH',
    headers: { 'If-Match': `"${profile.version}"` }, ...jsonBody(changes) })).json() as Promise<Profile>;
}
export async function completeOnboarding(profile: Profile): Promise<Profile> {
  return (await apiRequest('/me/onboarding:complete', { method: 'POST', headers: { 'If-Match': `"${profile.version}"` } })).json() as Promise<Profile>;
}
export async function getConsents(): Promise<Consent[]> {
  return (await apiRequest('/me/consents')).json() as Promise<Consent[]>;
}
/** Bật một consent (ví dụ `THINKING_PATTERNS`); chưa từng có bản ghi thì dùng phiên bản tài liệu `v1` như web. */
export async function grantConsent(type: string, documentVersion = 'v1') {
  await apiRequest(`/me/consents/${encodeURIComponent(type)}`, { method: 'PUT', ...jsonBody({ documentVersion, granted: true }) });
}
export async function revokeConsent(consent: Consent) {
  await apiRequest(`/me/consents/${encodeURIComponent(consent.type)}`, { method: 'PUT',
    ...jsonBody({ documentVersion: consent.documentVersion, granted: false }) });
}

/** `POST /me/password` (spec UC-03). Backend giữ phiên hiện tại và thu hồi các phiên khác. */
export async function changePassword(currentPassword: string, newPassword: string) {
  await apiRequest('/me/password', { method: 'POST', ...jsonBody({ currentPassword, newPassword }) });
}

/** Khớp `IdentityService`: không chứa phần trước `@` (khi dài ≥ 4) hoặc cả email, không phân biệt hoa thường. */
export function passwordContainsEmail(password: string, email?: string | null): boolean {
  if (!email || !email.includes('@') || !password) return false;
  const lower = password.toLowerCase();
  const address = email.toLowerCase();
  const local = address.split('@')[0];
  return (local.length >= 4 && lower.includes(local)) || lower.includes(address);
}

export function changePasswordErrorMessage(cause: unknown): string {
  if (cause instanceof ApiError) {
    switch (cause.detail) {
      case 'CURRENT_PASSWORD_INCORRECT': case 'current-password-required': return 'Mật khẩu hiện tại không đúng.';
      case 'NEW_PASSWORD_SAME_AS_OLD': return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
      case 'PASSWORD_CONTAINS_USER_INFO': return 'Mật khẩu không được chứa phần tên trong email của bạn.';
      case 'PASSWORD_LENGTH_INVALID': case 'new-password-required': return 'Mật khẩu mới cần dài 12–72 byte.';
      case 'OAUTH_ONLY_ACCOUNT': return 'Tài khoản đăng nhập bằng Google không có mật khẩu để đổi.';
      case 'ACCOUNT_NOT_ACTIVE': return 'Tài khoản chưa ở trạng thái hoạt động.';
    }
    if (cause.status === 429) return 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.';
    return cause.message;
  }
  return 'Chưa thể đổi mật khẩu. Vui lòng thử lại.';
}

/**
 * "Bắt đầu lại" (`POST /me/data:reset`): xóa vĩnh viễn dữ liệu nhật ký, giữ tài khoản. Tài khoản có mật khẩu phải
 * nhập mật khẩu; tài khoản Google phải đăng nhập trong 10 phút gần nhất.
 */
export async function resetAccountData(password: string | null) {
  await apiRequest('/me/data:reset', { method: 'POST', ...jsonBody({ ...(password ? { password } : {}), confirm: true }) });
}

/** Đóng tài khoản ngay và thu hồi mọi phiên; xóa vào `scheduledFor` trừ khi người dùng đăng nhập lại (spec UC-23). */
export async function requestAccountDeletion(password: string | null): Promise<{ scheduledFor: string }> {
  return (await apiRequest('/account-deletion-requests', { method: 'POST',
    ...jsonBody(password ? { password } : {}) })).json() as Promise<{ scheduledFor: string }>;
}

export function deletionErrorMessage(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.detail === 'LAST_ADMIN') return 'Bạn là quản trị viên duy nhất đang hoạt động. Hãy thêm một quản trị viên khác trước khi xóa tài khoản này.';
    if (cause.status === 409) return 'Tài khoản này đã có yêu cầu xóa.';
    return resetErrorMessage(cause);
  }
  return 'Chưa gửi được yêu cầu. Vui lòng thử lại.';
}

export function resetErrorMessage(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.detail === 'PASSWORD_INCORRECT') return 'Mật khẩu không đúng.';
    if (cause.detail === 'RECENT_LOGIN_REQUIRED') return 'Vì lý do an toàn, hãy đăng xuất, đăng nhập lại rồi thử trong vòng 10 phút.';
    if (cause.status === 429) return 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau.';
    return cause.message;
  }
  return 'Chưa thể xóa dữ liệu. Vui lòng thử lại.';
}
