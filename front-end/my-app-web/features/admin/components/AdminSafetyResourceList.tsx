import Link from 'next/link';
import { phoneLink } from '@/features/journal';
import type { AdminSafetyResource } from '../api/safety-api';
import { needsRecheck, safetyResourceHref, safetyResourceTypeLabel } from '../utils/safety-resources';
import styles from '../styles/admin.module.css';
import { AdminSafetyResourceStatus } from './AdminSafetyResourceStatus';

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN') : 'Chưa');

function Rows({ items }: { items: AdminSafetyResource[] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Nguồn</th>
          <th>Loại</th>
          <th>Liên hệ</th>
          <th>Trạng thái</th>
          <th>Kiểm tra gần nhất</th>
          <th className={styles.end}><span className="sr-only">Thao tác</span></th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td data-label="Nguồn"><b className="min-w-0 [overflow-wrap:anywhere]">{item.name}</b></td>
            <td data-label="Loại">{safetyResourceTypeLabel(item.resourceType)}</td>
            <td data-label="Liên hệ"><span className={phoneLink(item.contactValue) ? 'whitespace-nowrap' : 'min-w-0 [overflow-wrap:anywhere]'}>{item.contactValue ?? 'Không có'}</span></td>
            <td data-label="Trạng thái"><AdminSafetyResourceStatus item={item} /></td>
            <td data-label="Kiểm tra gần nhất">{day(item.verifiedAt)}</td>
            <td className={styles.end}>
              <Link href={safetyResourceHref(item.id)} className={styles.button} aria-label={`Mở nguồn ${item.name}`}>Mở</Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface AdminSafetyResourceListProps {
  items?: AdminSafetyResource[];
  failed: boolean;
}

export function AdminSafetyResourceList({ items, failed }: AdminSafetyResourceListProps) {
  // Contacts to check again first, then drafts, then the rest; the backend's order (newest first) inside each.
  const rank = (item: AdminSafetyResource) => (needsRecheck(item) ? 0 : item.status === 'DRAFT' ? 1 : 2);
  const current = items?.filter((item) => item.status !== 'RETIRED').sort((a, b) => rank(a) - rank(b)) ?? [];
  const retired = items?.filter((item) => item.status === 'RETIRED') ?? [];

  return (
    <>
      {items && !items.some((item) => item.visible) && (
        <p role="status" className={styles.error}>
          Người dùng chưa thấy liên hệ cụ thể nào trong màn hỗ trợ an toàn, chỉ có lời nhắc chung.
        </p>
      )}
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>Nguồn hỗ trợ</h2>
          <Link href="/admin/safety?view=new" className={`${styles.button} ${styles.primary}`}>Thêm nguồn</Link>
        </div>
        {current.length > 0 ? <Rows items={current} /> : (
          <p className={`${styles.pad} ${styles.note}`}>
            {items ? 'Chưa có nguồn nào.' : failed ? 'Chưa tải được danh sách nguồn.' : 'Đang tải danh sách nguồn...'}
          </p>
        )}
        {retired.length > 0 && (
          <details className={styles.tableDetails}>
            <summary>Đã rút hoặc đã được thay ({retired.length})</summary>
            <Rows items={retired} />
          </details>
        )}
      </section>
    </>
  );
}
