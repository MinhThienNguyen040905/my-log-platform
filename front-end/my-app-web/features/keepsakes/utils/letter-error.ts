import { ApiError } from '@/lib/api/client';

/** Translation key for a failed letter request. */
export function letterErrorKey(error: unknown): string {
  if (error instanceof ApiError && error.message === 'LETTER_LIMIT_REACHED') return 'keepsakes.errors.limit';
  if (error instanceof ApiError && error.status === 409) return 'keepsakes.errors.changed';
  return 'keepsakes.errors.failed';
}
