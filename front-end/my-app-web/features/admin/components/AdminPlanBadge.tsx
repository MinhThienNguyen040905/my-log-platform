import type { AdminUserItem } from '../api/types';
import styles from '../styles/admin.module.css';

/** Plan in force; a stored Pro that has expired is marked so the admin can renew it (UC-30 §6). */
export function AdminPlanBadge({ user }: { user: Pick<AdminUserItem, 'plan' | 'effectivePlan'> }) {
  if (user.effectivePlan === 'PRO') return <span className={`${styles.tag} ${styles.pro}`}>Pro</span>;
  return <span className={styles.tag}>Free{user.plan === 'PRO' ? ' · Pro hết hạn' : ''}</span>;
}
