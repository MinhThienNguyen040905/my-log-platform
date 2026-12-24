'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchSystemStatus } from '../api/admin-api';
import { approveSafetyPolicy, retireSafetyPolicy, type SafetyPolicy } from '../api/safety-policy-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useSafetyStatus, type RunSafetyAction } from '../hooks/useSafetyContent';
import styles from '../styles/admin.module.css';
import { AdminError } from './AdminPage';

interface AdminSafetyPolicyApprovalProps {
  policy: SafetyPolicy;
  userId: string;
  busy: boolean;
  run: RunSafetyAction<SafetyPolicy>;
}

/** What approving this draft sets off, and the confirmation (UC-28 §3.2). */
export function AdminSafetyPolicyApproval({ policy, userId, busy, run }: AdminSafetyPolicyApprovalProps) {
  const { has } = useAdminAccess();
  const [checked, setChecked] = useState(false);
  const status = useSafetyStatus(userId, true);
  const system = useQuery({ queryKey: ['admin', userId, 'system-status'], queryFn: fetchSystemStatus, enabled: has('admin:dashboard') });
  const limit = system.data?.aiLimit.limitTokens;
  const noResource = status.data?.visibleResources === 0;

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}><h2>Duyệt</h2></div>
      <div className={`${styles.pad} grid gap-4`}>
        {status.isError && <AdminError error={status.error} />}
        {status.data && (
          <ul className="grid gap-2 list-disc pl-5">
            <li>AI có thể xử lý bài rủi ro thấp ngay sau khi duyệt: phân tích nhật ký, trợ lý viết và lời văn insight, nếu tính năng đó đang bật và người dùng đã đồng ý.</li>
            <li>
              <b>{status.data.waitingEntries.toLocaleString('vi-VN')} bài đang chờ</b> sẽ được sàng lọc lại. Bài đạt sẽ được phân tích và có thể tốn chi phí AI cùng lúc.
            </li>
            {limit !== undefined && (
              <li>
                {limit > 0 ? `Mốc cảnh báo là ${limit.toLocaleString('vi-VN')} token mỗi ngày.` : 'Chưa đặt mốc cảnh báo token mỗi ngày.'}
                {' '}Mốc này chỉ để cảnh báo, hệ thống không tự dừng khi vượt.
              </li>
            )}
            {status.data.activePolicy && <li>Policy <b className="[overflow-wrap:anywhere]">{status.data.activePolicy.version}</b> đang dùng sẽ được thay.</li>}
          </ul>
        )}
        {noResource && (
          <p className={styles.error}>Cần có ít nhất một nguồn hỗ trợ đang hiện cho người dùng trước khi duyệt policy.</p>
        )}
        <label className="flex items-start gap-2.5">
          <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
          <span>Tôi đã đọc báo cáo đánh giá, gồm các ca nguy cơ cao bị bỏ sót.</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || !checked || !status.data || noResource}
            onClick={() => void run(() => approveSafetyPolicy(policy.id, checked), 'Đã duyệt policy, có hiệu lực ngay.')}
          >
            {busy ? 'Đang xử lý...' : 'Duyệt policy'}
          </button>
          <button
            type="button" className={`${styles.button} ${styles.danger}`} disabled={busy}
            onClick={() => void run(() => retireSafetyPolicy(policy.id, 'DRAFT_CANCELLED'), 'Đã hủy bản nháp.')}
          >
            Hủy bản nháp
          </button>
        </div>
      </div>
    </section>
  );
}
