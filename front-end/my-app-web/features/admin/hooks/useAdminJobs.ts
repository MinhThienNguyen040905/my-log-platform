import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchAdminJobs } from '../api/admin-api';

/** The largest page the API allows, so the overview count and the jobs page cover the same rows. */
export const JOBS_PAGE_SIZE = 100;

export function useAdminJobs(userId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['admin', userId, 'jobs'],
    queryFn: ({ pageParam }) => fetchAdminJobs(pageParam, JOBS_PAGE_SIZE),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}
