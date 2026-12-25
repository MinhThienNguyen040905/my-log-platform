import { ApiError } from '@/lib/api/client';

/** Translation key for a failed small-win request. */
export function winErrorKey(error: unknown): string {
  if (error instanceof ApiError && error.message === 'WIN_LIMIT_REACHED') return 'keepsakes.wins.errors.limit';
  if (error instanceof ApiError && error.status === 409) return 'keepsakes.wins.errors.changed';
  if (error instanceof ApiError && error.status === 404) return 'keepsakes.wins.errors.gone';
  return 'keepsakes.errors.failed';
}
