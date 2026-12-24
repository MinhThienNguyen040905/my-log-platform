import type { AdminSafetyResource } from '../api/safety-api';
import { needsRecheck } from '../utils/safety-resources';
import styles from '../styles/admin.module.css';

export function AdminSafetyResourceStatus({ item }: { item: AdminSafetyResource }) {
  return (
    <span className="inline-flex flex-wrap gap-1.5 max-[700px]:justify-end">
      {item.status === 'DRAFT' && <span className={styles.tag}>{item.replacesId ? 'Bản nháp thay thế' : 'Bản nháp'}</span>}
      {item.status === 'RETIRED' && <span className={styles.tag}>Đã rút</span>}
      {item.status === 'APPROVED' && (item.visible
        ? <span className={`${styles.tag} ${styles.good}`}>Người dùng đang thấy</span>
        : <span className={`${styles.tag} ${styles.bad}`}>Đã duyệt nhưng chưa hiện</span>)}
      {needsRecheck(item) && <span className={`${styles.tag} ${styles.wait}`}>Cần kiểm tra lại</span>}
    </span>
  );
}
