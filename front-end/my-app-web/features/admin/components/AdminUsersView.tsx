'use client';

import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchAdminUserMetadata, fetchAdminUsers } from '../api/admin-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { AdminLoadMore } from './AdminLoadMore';
import { AdminError, AdminPage } from './AdminPage';
import { AdminUserLookup } from './AdminUserLookup';
import { AdminUserTable } from './AdminUserTable';

export function AdminUsersView() {
  const { userId, has } = useAdminAccess();
  const client = useQueryClient();
  const [foundId, setFoundId] = useState<string | null>(null);
  const canRead = has('users:read-metadata');
  const query = useInfiniteQuery({
    queryKey: ['admin', userId, 'users'],
    queryFn: ({ pageParam }) => fetchAdminUsers(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: canRead,
  });
  // The account found by email; it may be far down the list, so it is refreshed by id.
  const found = useQuery({
    queryKey: ['admin', 'user-metadata', foundId],
    queryFn: () => fetchAdminUserMetadata(foundId!),
    enabled: foundId !== null,
  });
  const list = query.data?.pages.flatMap((page) => page.items) ?? [];
  const users = foundId ? (found.data ? [found.data] : []) : list;
  const shown = foundId ? found : query;
  const refresh = () => {
    void query.refetch();
    if (foundId) void found.refetch();
  };

  return (
    <AdminPage section="users" onRefresh={refresh} refreshing={shown.isFetching}>
      <AdminUserLookup
        active={foundId !== null}
        onFound={(user) => { client.setQueryData(['admin', 'user-metadata', user.id], user); setFoundId(user.id); }}
        onClear={() => setFoundId(null)}
      />
      {(shown.isLoadingError || shown.isRefetchError) && <AdminError error={shown.error} />}
      {!shown.isLoadingError && (
        <AdminUserTable
          key={foundId ?? 'all'}
          users={users}
          loading={shown.isPending}
          onRefresh={refresh}
          canSuspend={has('users:suspend')}
          canManagePlan={has('users:manage-plan')}
          canReadUsage={has('usage:read')}
          canReadActions={has('audit:read')}
          footer={!foundId && (
            <AdminLoadMore
              loaded={list.length}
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
