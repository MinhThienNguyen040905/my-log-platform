export type Profile = {
  userId: string;
  displayName: string | null;
  penName: string | null;
  onboardingGoals: string[];
  timezone: string;
  locale: string;
  onboardingCompletedAt: string | null;
  version: number;
  isAdmin?: boolean;
  /** Admin permissions the user holds; drives which parts of /admin are shown (spec 14-admin §3). */
  adminPermissions?: string[];
  /** Second factor of this session (UC-32). Missing from older backends, read as NOT_APPLICABLE. */
  adminMfa?: 'NOT_APPLICABLE' | 'SETUP_REQUIRED' | 'CODE_REQUIRED' | 'VERIFIED';
  /** Set only while VERIFIED. */
  adminMfaVerifiedUntil?: string | null;
  canChangePassword?: boolean;
  /** Insight-page mascot: sprout | cat | coffee | console | off. */
  mascot?: string;
  /** App colours: paper | moss | night; missing from older backends. */
  theme?: string;
  /** The account's own email; missing from older backends. */
  email?: string | null;
  /** Signed authenticated Cloudinary URL; legacy JPEG data URLs remain readable. */
  avatarUrl?: string | null;
  /** Plan in force (UC-30); missing from older backends, read as FREE. A label only for now. */
  plan?: 'FREE' | 'PRO';
  /** Set only while Pro has an end date. */
  planExpiresAt?: string | null;
  /** Whether account deletion is offered (UC-23); missing from older backends, read as off. */
  accountDeletionEnabled?: boolean;
};

export type Consent = { type: string; documentVersion: string; granted: boolean; decidedAt: string };

export class AccountApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly detail?: string
  ) {
    super(message);
    this.name = 'AccountApiError';
  }
}

const supportedOnboardingGoals = new Set(['REFLECTION', 'SLEEP', 'MINDFULNESS', 'EXERCISE', 'SOCIAL']);

export async function accountRequest(path: string, init: RequestInit = {}) {
  const response = await fetch(`/api/me${path}`, { cache: 'no-store', ...init });
  if (!response.ok) {
    let problem: { code?: string; detail?: string } | null = null;
    try { problem = await response.json(); } catch {}
    const code = problem?.code || problem?.detail;
    const detail = problem?.detail;
    if (response.status === 401) throw new AccountApiError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401, code, detail);
    if (response.status === 409) throw new AccountApiError('Hồ sơ đã thay đổi ở nơi khác. Vui lòng kiểm tra và thử lại.', 409, code, detail);
    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after') || '900';
      throw new AccountApiError(`Bạn đã thử sai quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(parseInt(retryAfter, 10) / 60)} phút.`, 429, 'RATE_LIMITED', detail);
    }
    if (response.status === 503) throw new AccountApiError('Không thể kết nối máy chủ. Vui lòng thử lại.', 503, code, detail);
    throw new AccountApiError(problem?.detail || 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.', response.status, code, detail);
  }
  return response;
}

export async function getProfile(): Promise<Profile> { return (await accountRequest('')).json(); }

export async function saveAvatar(file: File | null, version: number): Promise<Profile> {
  const body = file ? new FormData() : undefined;
  if (file && body) body.append('file', file);
  return (await accountRequest('/avatar', {
    method: file ? 'PUT' : 'DELETE', headers: { 'If-Match': `"${version}"` }, body,
  })).json();
}

export async function getConsents(): Promise<Consent[]> { return (await accountRequest('/consents')).json(); }

/**
 * "Start a new journey": permanently deletes the user's journal data and keeps the account. Refusals come back as
 * 403 with detail PASSWORD_INCORRECT or RECENT_LOGIN_REQUIRED, and 429 after too many wrong passwords.
 */
export async function resetAccountData(password: string | null): Promise<void> {
  await accountRequest('/data-reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(password ? { password } : {}), confirm: true }),
  });
}

/**
 * Closes the account and ends every session; it is deleted at `scheduledFor` unless the user signs in again (UC-23).
 * Refusals: 403 PASSWORD_INCORRECT or RECENT_LOGIN_REQUIRED, 409 LAST_ADMIN, 429 after too many wrong passwords.
 */
export async function requestAccountDeletion(password: string | null): Promise<{ scheduledFor: string }> {
  return (await accountRequest('/account-deletion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(password ? { password } : {}),
  })).json();
}

export async function setConsent(type: string, documentVersion: string, granted: boolean): Promise<void> {
  await accountRequest(`/consents/${encodeURIComponent(type)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentVersion, granted }),
  });
}

export async function updateProfile(data: Partial<Pick<Profile, 'displayName' | 'penName' | 'timezone' | 'locale' | 'onboardingGoals' | 'mascot' | 'theme'>>, version: number): Promise<Profile> {
  if (data.onboardingGoals?.some((goal) => !supportedOnboardingGoals.has(goal))
    || (data.onboardingGoals && new Set(data.onboardingGoals).size !== data.onboardingGoals.length)) {
    throw new Error('Mục tiêu không còn được hỗ trợ. Vui lòng tải lại trang và chọn lại.');
  }
  return (await accountRequest('', { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'If-Match': `"${version}"` }, body: JSON.stringify(data) })).json();
}

export async function completeOnboarding(version: number): Promise<Profile> {
  return (await accountRequest('/onboarding', { method: 'POST', headers: { 'If-Match': `"${version}"` } })).json();
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await accountRequest('/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
