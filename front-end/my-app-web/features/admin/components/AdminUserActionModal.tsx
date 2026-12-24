'use client';

import { useState } from 'react';
import styles from '../styles/admin.module.css';
import { AdminDialog } from './AdminDialog';

export type AdminUserAction = 'SUSPEND' | 'RESTORE';

/** Reason codes offered on the web (UC-24 §7); the backend checks only their format. */
const ACTIONS: Record<AdminUserAction, { title: string; note: string; confirm: string; reasons: [code: string, label: string][] }> = {
  SUSPEND: {
    title: 'Đình chỉ tài khoản này?',
    note: 'Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho đến khi bạn khôi phục.',
    confirm: 'Xác nhận đình chỉ',
    reasons: [
      ['SECURITY_VIOLATION', 'Vi phạm chính sách bảo mật'],
      ['SUSPICIOUS_LOGIN_BURST', 'Đăng nhập dồn dập bất thường'],
      ['USER_ACCOUNT_LOCKED_REQUEST', 'Người dùng yêu cầu khóa'],
      ['MALICIOUS_INPUT_PATTERN', 'Gửi dữ liệu bất thường'],
    ],
  },
  RESTORE: {
    title: 'Khôi phục tài khoản này?',
    note: 'Người dùng có thể đăng nhập lại và xem dữ liệu của họ như trước.',
    confirm: 'Xác nhận khôi phục',
    reasons: [
      ['APPEAL_APPROVED', 'Chấp thuận khiếu nại của người dùng'],
      ['VERIFICATION_COMPLETED', 'Đã xác minh tài khoản'],
      ['MISTAKEN_SUSPENSION_RESOLVED', 'Đình chỉ nhầm'],
    ],
  },
};

interface AdminUserActionModalProps {
  actionType: AdminUserAction;
  userId: string;
  onClose: () => void;
  onConfirm: (reasonCode: string) => Promise<void>;
}

/** Render only while open, so each opening starts from its own first reason. */
export function AdminUserActionModal({ actionType, userId, onClose, onConfirm }: AdminUserActionModalProps) {
  const action = ACTIONS[actionType];
  const [reasonCode, setReasonCode] = useState(action.reasons[0][0]);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onConfirm(reasonCode);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog variant="modal" title={action.title} subtitle={<code>{userId}</code>} closeLabel="Đóng hộp thoại" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-5">
        <p>{action.note}</p>
        <label className={styles.field}>
          Lý do
          <select value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
            {action.reasons.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={onClose} disabled={saving}>Hủy</button>
          <button type="submit" className={`${styles.button} ${actionType === 'SUSPEND' ? styles.danger : styles.primary}`} disabled={saving}>
            {saving ? 'Đang xử lý...' : action.confirm}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
