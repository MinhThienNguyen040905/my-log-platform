const key = 'mylog-account-deletion-scheduled';

/** Carries the deletion date from Settings to the sign-in page, where a closed account ends up (UC-23). */
export function rememberDeletionNotice(scheduledFor: string) {
  try { sessionStorage.setItem(key, scheduledFor); } catch { /* The confirmation email says the same. */ }
}

/** ISO time of the deletion, or '' when there is nothing (valid) to show. */
export function readDeletionNotice(): string {
  try {
    const value = sessionStorage.getItem(key) ?? '';
    return Date.parse(value) > Date.now() ? value : '';
  } catch { return ''; }
}

export function forgetDeletionNotice() {
  try { sessionStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}
