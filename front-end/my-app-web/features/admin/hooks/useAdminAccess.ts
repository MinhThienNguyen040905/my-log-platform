import { useAccount } from '@/features/user';
import { ADMIN_SECTIONS, type AdminSection } from '../utils/sections';

/** What the signed-in user may see in /admin. Display only: the backend checks every endpoint. */
export function useAdminAccess() {
  const { userId, accountProfile } = useAccount();
  const granted = new Set(accountProfile.adminPermissions ?? []);
  const has = (permission: string) => granted.has(permission);
  const mfa = accountProfile.adminMfa ?? 'NOT_APPLICABLE';
  const { overview, security, ...rest } = ADMIN_SECTIONS;
  const opened: AdminSection[] = Object.values(rest).filter((section) => section.anyOf.some(has));
  const isAdmin = opened.length > 0 || has('admin:dashboard');
  const sections: AdminSection[] = isAdmin ? [overview, ...opened, ...(mfa === 'VERIFIED' ? [security] : [])] : [];
  return { userId, has, sections, mfa };
}
