'use client';

import { useState } from 'react';
import type { AccountPlan, AdminUserItem } from '../api/types';
import { changeAdminUserPlan } from '../api/admin-api';
import { useToast } from '@/providers/ToastProvider';
import { ApiError } from '@/lib/api/client';
import styles from '../styles/admin.module.css';

/** Reason codes offered on the web (UC-30 §9); the backend checks only their format. */
const REASONS: Record<AccountPlan, { code: string; label: string }[]> = {
  PRO: [
    { code: 'PROMOTION', label: 'Khuyến mãi' },
    { code: 'SUPPORT_COMPENSATION', label: 'Bù đắp từ hỗ trợ' },
    { code: 'BETA_TESTER', label: 'Người dùng thử nghiệm' },
    { code: 'MANUAL_PAYMENT', label: 'Đã thanh toán ngoài hệ thống' },
  ],
  FREE: [
    { code: 'PLAN_ENDED', label: 'Hết thời gian Pro' },
    { code: 'MISTAKEN_GRANT', label: 'Cấp nhầm' },
    { code: 'USER_REQUEST', label: 'Người dùng yêu cầu' },
  ],
};

/** End of the chosen day in the admin's local time, as an ISO instant. */
const endOfDay = (date: string) => new Date(`${date}T23:59:59`).toISOString();
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

interface AdminUserPlanFormProps {
  user: AdminUserItem;
  onChanged: (user: AdminUserItem) => void;
}

/** Shown only with `users:manage-plan`. Granting Pro unlocks nothing yet: the plan is a label (UC-30 §2). */
export function AdminUserPlanForm({ user, onChanged }: AdminUserPlanFormProps) {
  const [plan, setPlan] = useState<AccountPlan>(user.effectivePlan === 'PRO' ? 'FREE' : 'PRO');
  const [expiryDate, setExpiryDate] = useState('');
  const [reasonCode, setReasonCode] = useState(REASONS.PRO[0].code);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const choosePlan = (next: AccountPlan) => {
    setPlan(next);
    setReasonCode(REASONS[next][0].code);
    if (next === 'FREE') setExpiryDate('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const updated = await changeAdminUserPlan(user.id, {
        plan,
        expiresAt: plan === 'PRO' && expiryDate ? endOfDay(expiryDate) : null,
        reasonCode,
      });
      showToast({ title: 'Đã cập nhật gói', message: `Tài khoản ${user.id.slice(0, 8)}... đang ở gói ${updated.effectivePlan}.`, type: 'success' });
      onChanged(updated);
    } catch (error) {
      showToast({ title: 'Không đổi được gói', message: error instanceof ApiError ? error.message : 'Vui lòng thử lại.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${styles.box} grid gap-3`} data-testid="admin-plan-form">
      <h3 className="font-space text-base font-semibold">Đổi gói</h3>
      <div className={styles.segments} role="group" aria-label="Gói mới">
        <button type="button" onClick={() => choosePlan('FREE')} aria-pressed={plan === 'FREE'}>Free</button>
        <button type="button" onClick={() => choosePlan('PRO')} aria-pressed={plan === 'PRO'}>Pro</button>
      </div>
      {plan === 'PRO' && (
        <label className={styles.field}>
          Hết hạn (để trống nếu không thời hạn)
          <input type="date" value={expiryDate} min={today()} onChange={(event) => setExpiryDate(event.target.value)} />
        </label>
      )}
      <label className={styles.field}>
        Lý do
        <select value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
          {REASONS[plan].map((reason) => <option key={reason.code} value={reason.code}>{reason.label}</option>)}
        </select>
      </label>
      <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={saving}>
        {saving ? 'Đang lưu...' : 'Lưu gói'}
      </button>
    </form>
  );
}
