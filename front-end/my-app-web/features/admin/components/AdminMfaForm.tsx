'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { adminMfaError } from '../api/admin-mfa-api';
import styles from '../styles/admin.module.css';

interface AdminMfaFormProps {
  label: string;
  /** `code`: six digits from the app. `recovery`: one saved code. `password`: the account password. */
  kind: 'code' | 'recovery' | 'password';
  submitLabel: string;
  onSubmit: (value: string) => Promise<unknown>;
  autoFocus?: boolean;
}

const INPUT = {
  code: { inputMode: 'numeric', autoComplete: 'one-time-code' },
  recovery: { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, maxLength: 40 },
  password: { type: 'password', autoComplete: 'current-password', maxLength: 128 },
} as const;

/** One value to prove who is asking, with its error next to it. Pasted codes may contain spaces. */
export function AdminMfaForm({ label, kind, submitLabel, onSubmit, autoFocus = false }: AdminMfaFormProps) {
  const [value, setValue] = useState('');
  const send = useMutation({ mutationFn: onSubmit, onError: () => setValue('') });
  const ready = kind === 'code' ? value.length === 6 : value.trim().length > 0;

  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (ready && !send.isPending) send.mutate(value); }}>
      <label className={styles.field}>
        {label}
        <input
          {...INPUT[kind]}
          className={kind === 'code' ? styles.codeInput : undefined}
          value={value}
          autoFocus={autoFocus}
          onChange={(event) => setValue(kind === 'code' ? event.target.value.replace(/\D/g, '').slice(0, 6) : event.target.value)}
        />
      </label>
      {send.isError && <p role="alert" className={styles.error}>{adminMfaError(send.error)}</p>}
      <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={!ready || send.isPending}>
        {send.isPending ? 'Đang kiểm tra...' : submitLabel}
      </button>
    </form>
  );
}
