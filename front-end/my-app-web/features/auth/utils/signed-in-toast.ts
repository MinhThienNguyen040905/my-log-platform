import type { TFunction } from 'i18next';
import { forgetDeletionNotice } from '../deletion-notice';

/** The greeting after signing in, or the news that it cancelled the account deletion (UC-23). */
export async function signedInToast(response: Response, t: TFunction) {
  forgetDeletionNotice();
  const body: { deletionCancelled?: boolean } | null = await response.json().catch(() => null);
  return body?.deletionCancelled
    ? { title: t('auth.deletionCancelled'), message: t('auth.deletionCancelledDetail'), type: 'success' as const, duration: 12000 }
    : { title: t('auth.loginSuccess'), type: 'success' as const };
}
