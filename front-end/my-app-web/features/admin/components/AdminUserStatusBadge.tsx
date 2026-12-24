import { accountStatusLabel } from '../utils/labels';
import styles from '../styles/admin.module.css';

/** Account status; only ACTIVE and SUSPENDED can be changed by an admin (UC-24 §5). */
export function AdminUserStatusBadge({ status }: { status: string }) {
  const tone = status === 'ACTIVE' ? styles.good : status === 'SUSPENDED' ? styles.bad : styles.wait;
  return <span className={`${styles.tag} ${tone}`}>{accountStatusLabel(status)}</span>;
}
