'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchAdminUsage } from '../api/admin-api';
import type { AdminUsage, UsageDays, UsageSort } from '../api/types';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { aiOperationLabel } from '../utils/labels';
import { formatCount, formatUsd } from '../utils/usage-format';
import styles from '../styles/admin.module.css';
import { AdminError, AdminPage } from './AdminPage';
import { AdminPlanBadge } from './AdminPlanBadge';
import { AdminUserUsageDialog } from './AdminUserUsage';
import { UsageDailyChart } from './UsageDailyChart';
import { UsageTotals } from './UsageTotals';

const PERIODS: UsageDays[] = [7, 30];
const SORTS: [UsageSort, string][] = [
  ['cost', 'Chi phí'], ['aiCalls', 'Lượt AI'], ['requests', 'Request'], ['rateLimited', 'Bị giới hạn'],
];

export function AdminUsageView() {
  const { userId, has } = useAdminAccess();
  const [days, setDays] = useState<UsageDays>(7);
  const [sort, setSort] = useState<UsageSort>('cost');
  const [opened, setOpened] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['admin', userId, 'usage', days, sort],
    queryFn: () => fetchAdminUsage(days, sort),
    placeholderData: keepPreviousData,
    enabled: has('usage:read'),
  });

  return (
    <AdminPage section="usage" onRefresh={() => void query.refetch()} refreshing={query.isFetching}>
      <div className={`${styles.segments} ${styles.onPaper} w-full max-w-60`} role="group" aria-label="Khoảng thời gian">
        {PERIODS.map((period) => (
          <button key={period} type="button" aria-pressed={days === period} onClick={() => setDays(period)}>{period} ngày</button>
        ))}
      </div>
      {query.isError && <AdminError error={query.error} />}
      {query.isPending && <p className={styles.note}>Đang tải mức sử dụng...</p>}
      {query.data && (
        <>
          <section className={styles.panel} aria-label="Tổng cộng"><UsageTotals usage={query.data.totals} /></section>
          <UsageDailyChart daily={query.data.daily} />
          <OperationsTable operations={query.data.operations} />
          <TopUsersTable users={query.data.topUsers} sort={sort} onSort={setSort} onOpen={setOpened} />
          <p className={styles.note}>
            Ngày tính theo giờ UTC, tức đổi ngày lúc 7:00 sáng giờ Việt Nam. Chỉ đếm người đã đăng nhập, không lưu nội dung,
            IP hay đường dẫn. Số liệu tự xóa sau 90 ngày, hoặc sớm hơn khi tài khoản bị xóa hay người dùng bắt đầu lại.
          </p>
        </>
      )}
      {opened && <AdminUserUsageDialog userId={opened} days={days} onClose={() => setOpened(null)} />}
    </AdminPage>
  );
}

function OperationsTable({ operations }: { operations: AdminUsage['operations'] }) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}><h2>AI dùng vào việc gì</h2></div>
      <table className={styles.table}>
        <thead>
          <tr><th>Việc</th><th>Mô hình</th><th className={styles.end}>Lượt AI</th><th className={styles.end}>Token</th><th className={styles.end}>Chi phí</th></tr>
        </thead>
        <tbody>
          {operations.length === 0 && <tr><td colSpan={5} className={styles.empty}>Chưa có lượt AI nào trong khoảng này.</td></tr>}
          {operations.map((item) => (
            <tr key={`${item.operation} ${item.model}`}>
              <td data-label="Việc"><b>{aiOperationLabel(item.operation)}</b></td>
              <td data-label="Mô hình" className="break-all">{item.model}</td>
              <td data-label="Lượt AI" className={styles.end}>{formatCount(item.aiCalls)}</td>
              <td data-label="Token" className={styles.end}>{formatCount(item.tokens)}</td>
              <td data-label="Chi phí" className={styles.end}>{formatUsd(item.estimatedCostUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

interface TopUsersTableProps {
  users: AdminUsage['topUsers'];
  sort: UsageSort;
  onSort: (sort: UsageSort) => void;
  onOpen: (userId: string) => void;
}

function TopUsersTable({ users, sort, onSort, onOpen }: TopUsersTableProps) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h2>Người dùng dùng nhiều nhất</h2>
        <label className={styles.field}>
          Sắp xếp theo
          <select value={sort} onChange={(event) => onSort(event.target.value as UsageSort)}>
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Mã tài khoản</th><th>Gói</th><th className={styles.end}>Request</th><th className={styles.end}>Lượt AI</th>
            <th className={styles.end}>Token</th><th className={styles.end}>Chi phí</th><th className={styles.end}>Lần 429</th>
            <th className={styles.end}><span className="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          {users.length === 0 && <tr><td colSpan={8} className={styles.empty}>Chưa có số liệu trong khoảng này.</td></tr>}
          {users.map((user) => (
            <tr key={user.userId}>
              <td data-label="Mã tài khoản"><code title={user.userId}>{user.userId.slice(0, 13)}...</code></td>
              <td data-label="Gói"><AdminPlanBadge user={{ plan: user.effectivePlan, effectivePlan: user.effectivePlan }} /></td>
              <td data-label="Request" className={styles.end}>{formatCount(user.requests)}</td>
              <td data-label="Lượt AI" className={styles.end}>{formatCount(user.aiCalls)}</td>
              <td data-label="Token" className={styles.end}>{formatCount(user.tokens)}</td>
              <td data-label="Chi phí" className={styles.end}>{formatUsd(user.estimatedCostUsd)}</td>
              <td data-label="Lần 429" className={styles.end}>{formatCount(user.rateLimited)}</td>
              <td className={styles.end}>
                <button type="button" className={styles.button} onClick={() => onOpen(user.userId)} aria-label={`Chi tiết mức sử dụng ${user.userId}`}>Chi tiết</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
