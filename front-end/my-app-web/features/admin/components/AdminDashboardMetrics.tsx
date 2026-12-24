import type { AdminDashboardData } from '../api/types';
import styles from '../styles/admin.module.css';

/** System totals. The backend sends null for a total whose group is below the privacy threshold (UC-25). */
export function AdminDashboardMetrics({ data }: { data: AdminDashboardData | null }) {
  const totals: [string, number | null | undefined][] = [
    ['Người dùng hoạt động', data?.activeUsers],
    ['Bài nhật ký', data?.journalEntries],
    ['Lượt check-in', data?.dailyCheckins],
  ];
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}><h2>Toàn hệ thống</h2></div>
      <dl className={styles.metrics}>
        {totals.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{!data ? '…' : value?.toLocaleString('vi-VN') ?? 'Đã ẩn'}</dd>
          </div>
        ))}
      </dl>
      {data && (
        <p className={`${styles.pad} ${styles.note}`}>
          Số liệu chỉ hiện khi có từ {data.minimumCohortSize} người trở lên, để không suy ra được từng người.
        </p>
      )}
    </section>
  );
}
