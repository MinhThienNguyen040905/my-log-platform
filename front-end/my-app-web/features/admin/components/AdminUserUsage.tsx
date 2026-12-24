'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchAdminUserUsage } from '../api/admin-api';
import type { UsageDays } from '../api/types';
import styles from '../styles/admin.module.css';
import { AdminDialog } from './AdminDialog';
import { AdminError } from './AdminPage';
import { UsageTotals } from './UsageTotals';

/** One person's usage. Mounting it fetches, and each fetch is audited, so render it only on request. */
export function AdminUserUsage({ userId, days }: { userId: string; days: UsageDays }) {
  const query = useQuery({
    queryKey: ['admin', 'user-usage', userId, days],
    queryFn: () => fetchAdminUserUsage(userId, days),
    refetchOnReconnect: false,
  });
  if (query.isError) return <AdminError error={query.error} />;
  if (!query.data) return <p className={styles.note}>Đang tải mức sử dụng...</p>;
  return (
    <section aria-label={`Mức sử dụng ${days} ngày`} className={styles.compact}>
      <h3 className="font-space text-base font-semibold">Mức sử dụng {days} ngày</h3>
      <UsageTotals usage={query.data.totals} />
      <p className={styles.note}>Hệ thống đã ghi lại việc bạn mở số liệu này.</p>
    </section>
  );
}

export function AdminUserUsageDialog({ userId, days, onClose }: { userId: string; days: UsageDays; onClose: () => void }) {
  return (
    <AdminDialog variant="drawer" title="Mức sử dụng của tài khoản" subtitle={<code>{userId}</code>} closeLabel="Đóng mức sử dụng" onClose={onClose}>
      <AdminUserUsage userId={userId} days={days} />
    </AdminDialog>
  );
}
