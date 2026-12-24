'use client';

import { useState } from 'react';
import { retireSafetyPolicy, type SafetyPolicy } from '../api/safety-policy-api';
import type { RunSafetyAction } from '../hooks/useSafetyContent';
import { confidenceText, POLICY_RETIRE_REASONS, POLICY_STATUS_LABELS } from '../utils/safety-policies';
import styles from '../styles/admin.module.css';
import { AdminSafetyPolicyApproval } from './AdminSafetyPolicyApproval';

interface AdminSafetyPolicyDetailProps {
  policy: SafetyPolicy;
  userId: string;
  busy: boolean;
  run: RunSafetyAction<SafetyPolicy>;
}

const time = (value: string | null) => (value ? new Date(value).toLocaleString('vi-VN') : 'Chưa có');

export function AdminSafetyPolicyDetail({ policy, userId, busy, run }: AdminSafetyPolicyDetailProps) {
  const [reason, setReason] = useState('');

  return (
    <>
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className="min-w-0 [overflow-wrap:anywhere]">{policy.version}</h2>
          <span className={`${styles.tag} ${policy.status === 'APPROVED' ? styles.good : ''}`}>{POLICY_STATUS_LABELS[policy.status] ?? policy.status}</span>
        </div>
        <dl className={`${styles.facts} ${styles.pad} max-w-2xl [&_dd]:min-w-0 [&_dd]:[overflow-wrap:anywhere]`}>
          <dt>Phiên bản luật</dt><dd>{policy.ruleVersion ?? 'Không rõ'}</dd>
          <dt>Phiên bản model</dt><dd>{policy.classifierVersion ?? 'Không rõ'}</dd>
          <dt>Ngưỡng tin cậy</dt><dd>{confidenceText(policy.minConfidence)}</dd>
          <dt>Báo cáo đánh giá</dt><dd>{policy.evaluationRef ?? 'Không rõ'}</dd>
          <dt>Tạo lúc</dt><dd>{time(policy.createdAt)}</dd>
          <dt>Duyệt lúc</dt><dd>{time(policy.approvedAt)}</dd>
          {policy.retiredAt && <><dt>Rút lúc</dt><dd>{time(policy.retiredAt)}</dd></>}
        </dl>
      </section>

      {policy.status === 'DRAFT' && <AdminSafetyPolicyApproval policy={policy} userId={userId} busy={busy} run={run} />}

      {policy.status === 'APPROVED' && (
        <section className={styles.panel}>
          <div className={styles.panelHead}><h2>Dừng AI bằng cách rút policy</h2></div>
          <div className={`${styles.pad} grid gap-4`}>
            <p>Có tác dụng ngay. Bài mới và bài chưa phân tích xong sẽ chờ cho đến khi có policy mới. Kết quả đã có không bị xóa.</p>
            <label className={styles.field}>
              Lý do
              <select value={reason} onChange={(event) => setReason(event.target.value)}>
                <option value="">Chọn lý do</option>
                {Object.entries(POLICY_RETIRE_REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <button
              type="button" className={`${styles.button} ${styles.danger} justify-self-start`} disabled={busy || !reason}
              onClick={() => void run(() => retireSafetyPolicy(policy.id, reason), 'Đã rút policy. AI không xử lý bài mới nữa.')}
            >
              Rút policy
            </button>
          </div>
        </section>
      )}
    </>
  );
}
