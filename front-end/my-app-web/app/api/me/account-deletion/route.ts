import { clearTokens } from '@/features/auth/api/session';
import { accountProxy } from '@/features/user/api/proxy';

/** Closes the account (UC-23). The backend ends every session, so this browser's cookies go with it. */
export async function POST(request: Request) {
  const response = await accountProxy(request, '/account-deletion-requests');
  if (response.ok) await clearTokens();
  return response;
}
