'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchAdminUserActions } from '../api/admin-api';
import { adminActionLabel, reasonLabel } from '../utils/labels';
import styles from '../styles/admin.module.css';
import { AdminError } from './AdminPage';

/** What admins did to one account, newest first (UC-24). */
export function AdminUserActions({ userId }: { userId: string }) {
  const query = useInfiniteQuery({
    queryKey: ['admin', 'user-actions', userId],
    queryFn: ({ pageParam }) => fetchAdminUserActions(userId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const actions = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-label="Lịch sử thao tác" className={styles.compact}>
      <h3 className="font-space text-base font-semibold">Lịch sử thao tác</h3>
      {query.isError && <AdminError error={query.error} />}
      {query.isPending && <p className={styles.note}>Đang tải lịch sử...</p>}
      {query.isSuccess && actions.length === 0 && <p className={styles.note}>Chưa có thao tác quản trị nào.</p>}
      {actions.length > 0 && (
        <ul className={styles.log}>
          {actions.map((action) => (
            <li key={action.id}>
              <b>{adminActionLabel(action.action)}</b>
              <span className={styles.note}>
                {new Date(action.occurredAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}
                {action.reasonCode && ` · ${reasonLabel(action.reasonCode)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <button type="button" className={`${styles.button} justify-self-start`} onClick={() => void query.fetchNextPage()} disabled={query.isFetching}>
          {query.isFetching ? 'Đang tải...' : 'Xem thao tác cũ hơn'}
        </button>
      )}
    </section>
  );
}
