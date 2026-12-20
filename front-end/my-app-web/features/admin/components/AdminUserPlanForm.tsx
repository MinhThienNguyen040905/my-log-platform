'use client';

import React, { useState } from 'react';
import { Crown, Save } from 'lucide-react';
import type { AccountPlan, AdminUserItem } from '../api/types';
import { changeAdminUserPlan } from '../api/admin-api';
import { useToast } from '@/providers/ToastProvider';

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
    } catch {
      showToast({ title: 'Không đổi được gói', message: 'Kiểm tra ngày hết hạn, hoặc tài khoản có thể là của bạn hay đang bị xóa.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const planButton = (value: AccountPlan) => (
    <button
      type="button"
      onClick={() => choosePlan(value)}
      aria-pressed={plan === value}
      className={`flex-1 py-1.5 rounded-xl border-2 border-black font-space text-xs font-extrabold transition-all cursor-pointer ${
        plan === value ? 'bg-primary-container shadow-neo-xs' : 'bg-white hover:bg-paper-warm text-gray-700'
      }`}
    >
      {value}
    </button>
  );

  return (
    <form onSubmit={submit} className="bg-white p-5 rounded-2xl border-2 border-black shadow-neo-sm flex flex-col gap-3" data-testid="admin-plan-form">
      <h3 className="font-space text-xs font-extrabold uppercase text-black border-b border-black/15 pb-2 flex items-center gap-1.5">
        <Crown className="w-3.5 h-3.5" aria-hidden="true" />
        Đổi gói tài khoản
      </h3>
      <div className="flex gap-2" role="group" aria-label="Gói mới">
        {planButton('FREE')}
        {planButton('PRO')}
      </div>
      {plan === 'PRO' && (
        <label className="flex flex-col gap-1 font-space text-xs font-bold text-gray-700">
          Hết hạn (để trống nếu không thời hạn)
          <input
            type="date"
            value={expiryDate}
            min={today()}
            onChange={(event) => setExpiryDate(event.target.value)}
            className="p-2 border-2 border-black rounded-xl bg-paper-warm/30 font-mono text-xs focus:outline-none focus:bg-white"
          />
        </label>
      )}
      <label className="flex flex-col gap-1 font-space text-xs font-bold text-gray-700">
        Lý do
        <select
          value={reasonCode}
          onChange={(event) => setReasonCode(event.target.value)}
          className="p-2 border-2 border-black rounded-xl bg-paper-warm/30 font-space text-xs font-bold focus:outline-none cursor-pointer"
        >
          {REASONS[plan].map((reason) => (
            <option key={reason.code} value={reason.code}>{reason.label} ({reason.code})</option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={saving}
        className="self-end px-3 py-1.5 rounded-xl border-2 border-black bg-primary-container hover:bg-[#a5f01e] text-black font-space text-xs font-extrabold shadow-neo-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
      >
        <Save className="w-3.5 h-3.5" aria-hidden="true" />
        {saving ? 'Đang lưu...' : 'Lưu gói'}
      </button>
    </form>
  );
}
