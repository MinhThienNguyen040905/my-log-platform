'use client';

import Link from 'next/link';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useAdminJobs } from '../hooks/useAdminJobs';
import { AdminJobTable } from './AdminJobTable';
import { AdminLoadMore } from './AdminLoadMore';
import { AdminError, AdminPage } from './AdminPage';
import { AdminSystemJobs } from './AdminSystemJobs';
import styles from '../styles/admin.module.css';

interface AdminJobsViewProps {
  /** `?view=system` shows the work other than AI jobs. */
  view: 'ai' | 'system';
  /** `?status=`: filter to start with (the overview links to work that needs attention). */
  initialStatus?: string;
}

export function AdminJobsView({ view, initialStatus }: AdminJobsViewProps) {
  const { userId, has } = useAdminAccess();
  const query = useAdminJobs(userId, has('jobs:read') && view === 'ai');
  const jobs = query.data?.pages.flatMap((page) => page.items) ?? [];
  const client = useQueryClient();
  const systemKey = ['admin', userId, 'system-jobs'];
  const systemFetching = useIsFetching({ queryKey: systemKey }) > 0;
  const refresh = () => void (view === 'ai' ? query.refetch() : client.refetchQueries({ queryKey: systemKey, type: 'active' }));

  return (
    <AdminPage section="jobs" onRefresh={refresh} refreshing={view === 'ai' ? query.isFetching : systemFetching}>
      <nav aria-label="Loại tác vụ" className={`${styles.segments} justify-self-start`}>
        <Link href="/admin/jobs" aria-current={view === 'ai' ? 'true' : undefined}>Tác vụ AI</Link>
        <Link href="/admin/jobs?view=system" aria-current={view === 'system' ? 'true' : undefined}>Tác vụ khác</Link>
      </nav>
      {view === 'system' && <AdminSystemJobs key={initialStatus ?? ''} userId={userId} initialState={initialStatus} />}
      {view === 'ai' && (query.isLoadingError || query.isRefetchError) && <AdminError error={query.error} />}
      {view === 'ai' && !query.isLoadingError && (
        <AdminJobTable
          key={initialStatus ?? ''}
          jobs={jobs}
          initialStatus={initialStatus}
          loading={query.isPending}
          onRefresh={refresh}
          canRetry={has('jobs:retry')}
          footer={(
            <AdminLoadMore
              loaded={jobs.length}
              hasMore={query.hasNextPage}
              loading={query.isFetching}
              failed={query.isFetchNextPageError}
              onLoadMore={() => void query.fetchNextPage()}
            />
          )}
        />
      )}
    </AdminPage>
  );
}
