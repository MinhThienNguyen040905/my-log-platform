'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { lookupAdminUser } from '../api/admin-api';
import type { AdminUserItem } from '../api/types';
import styles from '../styles/admin.module.css';

interface AdminUserLookupProps {
  /** A lookup result is on screen instead of the full list. */
  active: boolean;
  onFound: (user: AdminUserItem) => void;
  onClear: () => void;
}

/** Finds one account by its exact address (UC-24). The address is dropped once found and never shown back. */
export function AdminUserLookup({ active, onFound, onClear }: AdminUserLookupProps) {
  const [email, setEmail] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSearching(true);
    setError('');
    try {
      onFound(await lookupAdminUser(email.trim()));
      setEmail('');
    } catch (cause) {
      onClear();
      const status = cause instanceof ApiError ? cause.status : 0;
      setError(status === 404 ? 'Không có tài khoản nào dùng email này.'
        : status === 429 ? 'Bạn đã tìm quá nhiều lần. Vui lòng thử lại sau.'
          : status === 400 ? 'Email chưa đúng định dạng.' : 'Không tìm được lúc này. Vui lòng thử lại.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <section className={`${styles.panel} ${styles.pad} grid gap-2`} aria-label="Tìm bằng email">
      <form onSubmit={submit} className={`${styles.fields} items-end`}>
        <label className={`${styles.field} flex-1 basis-64 max-w-md`}>
          Tìm bằng email chính xác
          <input type="email" required maxLength={254} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="ten@example.com" />
        </label>
        <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={searching}>
          {searching ? 'Đang tìm...' : 'Tìm tài khoản'}
        </button>
        {active && <button type="button" className={styles.button} onClick={onClear}>Hiện tất cả</button>}
      </form>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <p className={styles.note}>
        {active ? 'Đã tìm thấy 1 tài khoản, hiện ở bảng bên dưới.' : 'Kết quả không kèm email. Mỗi lần tìm đều được ghi lại.'}
      </p>
    </section>
  );
}
