'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { fetchAdminDashboard, fetchSystemStatus } from '../api/admin-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useAdminJobs } from '../hooks/useAdminJobs';
import { ADMIN_SECTIONS } from '../utils/sections';
import styles from '../styles/admin.module.css';
import { AdminDashboardMetrics } from './AdminDashboardMetrics';
import { AdminError, AdminPage } from './AdminPage';
import { AdminSystemStatus } from './AdminSystemStatus';

export function AdminOverviewView() {
  const { userId, has, sections } = useAdminAccess();
  const canSeeMetrics = has('admin:dashboard');
  const canSeeJobs = has('jobs:read');
  const metrics = useQuery({ queryKey: ['admin', userId, 'dashboard'], queryFn: fetchAdminDashboard, enabled: canSeeMetrics });
  const status = useQuery({ queryKey: ['admin', userId, 'system-status'], queryFn: fetchSystemStatus, enabled: canSeeMetrics });
  const jobsQuery = useAdminJobs(userId, canSeeJobs);
  const jobs = jobsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const failed = jobs.filter((job) => job.status === 'DEAD').length;

  const refresh = () => {
    if (canSeeMetrics) { void metrics.refetch(); void status.refetch(); }
    if (canSeeJobs) void jobsQuery.refetch();
  };

  return (
    <AdminPage section="overview" onRefresh={refresh} refreshing={metrics.isFetching || status.isFetching || jobsQuery.isFetching}>
      {canSeeJobs && (jobsQuery.isLoadingError ? <AdminError error={jobsQuery.error} /> : (
        <section className={styles.panel}>
          <div className={styles.panelHead}><h2>Việc cần xử lý</h2></div>
          <div className={styles.cards}>
            <Link href="/admin/jobs?status=DEAD" className={`${styles.card} ${failed > 0 ? styles.alert : ''}`}>
              <strong>{jobsQuery.isPending ? '…' : failed}</strong>
              <b>Tác vụ AI thất bại</b>
              <span className={styles.note}>
                {jobsQuery.isPending ? 'Đang tải...' : `Trong ${jobs.length} tác vụ gần nhất`}
              </span>
            </Link>
          </div>
        </section>
      ))}

      {canSeeMetrics && (status.isError
        ? <AdminError error={status.error} />
        : <AdminSystemStatus status={status.data ?? null} />)}

      {canSeeMetrics && (metrics.isError
        ? <AdminError error={metrics.error} />
        : <AdminDashboardMetrics data={metrics.data ?? null} />)}

      <section className={styles.panel}>
        <div className={styles.panelHead}><h2>Đi tới</h2></div>
        <div className={styles.cards}>
          {sections.filter((section) => section.href !== ADMIN_SECTIONS.overview.href).map((section) => (
            <Link key={section.href} href={section.href} className={styles.card}>
              <b>{section.label}</b>
              <span className={styles.note}>{section.description}</span>
            </Link>
          ))}
        </div>
      </section>
    </AdminPage>
  );
}
