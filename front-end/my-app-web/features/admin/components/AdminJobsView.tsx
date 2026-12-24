'use client';

import { useAdminAccess } from '../hooks/useAdminAccess';
import { useAdminJobs } from '../hooks/useAdminJobs';
import { AdminJobTable } from './AdminJobTable';
import { AdminLoadMore } from './AdminLoadMore';
import { AdminError, AdminPage } from './AdminPage';

/** `initialStatus` comes from `?status=` (the overview links to failed jobs). */
export function AdminJobsView({ initialStatus }: { initialStatus?: string }) {
  const { userId, has } = useAdminAccess();
  const query = useAdminJobs(userId, has('jobs:read'));
  const jobs = query.data?.pages.flatMap((page) => page.items) ?? [];
  const refresh = () => void query.refetch();

  return (
    <AdminPage section="jobs" onRefresh={refresh} refreshing={query.isFetching}>
      {(query.isLoadingError || query.isRefetchError) && <AdminError error={query.error} />}
      {!query.isLoadingError && (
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
