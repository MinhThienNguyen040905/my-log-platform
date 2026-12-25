'use client';

import { useMutation } from '@tanstack/react-query';
import { adminMfaError } from '../api/admin-mfa-api';
import styles from '../styles/admin.module.css';

/** Accounts without a password prove themselves with a Google sign-in from the last 10 minutes. */
export function AdminMfaGoogleStart({ onStart }: { onStart: () => Promise<unknown> }) {
  const start = useMutation({ mutationFn: onStart });
  return (
    <div className="grid gap-3">
      <p className={styles.note}>Bạn đăng nhập bằng Google, nên cần vừa đăng nhập trong 10 phút gần đây.</p>
      {start.isError && <p role="alert" className={styles.error}>{adminMfaError(start.error)}</p>}
      <button type="button" className={`${styles.button} ${styles.primary}`} disabled={start.isPending} onClick={() => start.mutate()}>
        Tiếp tục
      </button>
    </div>
  );
}
