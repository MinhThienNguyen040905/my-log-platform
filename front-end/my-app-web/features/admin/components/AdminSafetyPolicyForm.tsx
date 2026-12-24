'use client';

import { useId, useState } from 'react';
import { createSafetyPolicy, type SafetyPolicy } from '../api/safety-policy-api';
import type { RunSafetyAction } from '../hooks/useSafetyContent';
import styles from '../styles/admin.module.css';

interface AdminSafetyPolicyFormProps {
  busy: boolean;
  run: RunSafetyAction<SafetyPolicy>;
}

export function AdminSafetyPolicyForm({ busy, run }: AdminSafetyPolicyFormProps) {
  const hintId = useId();
  const [threshold, setThreshold] = useState('');
  const [evaluation, setEvaluation] = useState('');
  // A comma is the decimal separator people type in Vietnamese.
  const text = threshold.trim().replace(',', '.');
  const value = /^[01](\.\d{1,5})?$/.test(text) ? Number(text) : 0;
  const problem = !(value > 0 && value <= 1) ? 'Ngưỡng là một số lớn hơn 0 và không quá 1, tối đa 5 chữ số thập phân.'
    : !evaluation.trim() ? 'Cần ghi báo cáo đánh giá.' : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!busy && !problem) void run(() => createSafetyPolicy(value, evaluation.trim()), 'Đã tạo bản nháp policy.');
  };

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}><h2>Tạo policy</h2></div>
      <form onSubmit={save} className={`${styles.pad} grid gap-4`}>
        <p className={styles.box}>
          Hệ thống tự ghi phiên bản luật và model đang chạy vào bản nháp. Bản nháp chưa có tác dụng cho đến khi bạn duyệt.
        </p>
        <div className="grid gap-1.5">
          <label className={styles.field}>
            Ngưỡng tin cậy tối thiểu
            <input value={threshold} inputMode="decimal" maxLength={20} aria-describedby={hintId} onChange={(event) => setThreshold(event.target.value)} />
          </label>
          <p id={hintId} className={styles.note}>Lấy từ báo cáo đánh giá. Kết quả dưới ngưỡng này bị xem là chưa chắc chắn và AI không chạy.</p>
        </div>
        <label className={styles.field}>
          Báo cáo đánh giá (đường dẫn hoặc tên)
          <input value={evaluation} maxLength={500} onChange={(event) => setEvaluation(event.target.value)} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={busy || problem !== null}>
            {busy ? 'Đang tạo...' : 'Tạo bản nháp'}
          </button>
          {problem && <span className={styles.note}>{problem}</span>}
        </div>
      </form>
    </section>
  );
}
