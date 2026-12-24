'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchAdminUsers } from '../api/admin-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { AdminLoadMore } from './AdminLoadMore';
import { AdminError, AdminPage } from './AdminPage';
import { AdminUserTable } from './AdminUserTable';

export function AdminUsersView() {
  const { userId, has } = useAdminAccess();
  const query = useInfiniteQuery({
    queryKey: ['admin', userId, 'users'],
    queryFn: ({ pageParam }) => fetchAdminUsers(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: has('users:read-metadata'),
  });
  const users = query.data?.pages.flatMap((page) => page.items) ?? [];
  const refresh = () => void query.refetch();

  return (
    <AdminPage section="users" onRefresh={refresh} refreshing={query.isFetching}>
      {(query.isLoadingError || query.isRefetchError) && <AdminError error={query.error} />}
      {!query.isLoadingError && (
        <AdminUserTable
          users={users}
          loading={query.isPending}
          onRefresh={refresh}
          canSuspend={has('users:suspend')}
          canManagePlan={has('users:manage-plan')}
          canReadUsage={has('usage:read')}
          footer={(
            <AdminLoadMore
              loaded={users.length}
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
