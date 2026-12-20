import { Crown } from 'lucide-react';
import type { AdminUserItem } from '../api/types';

/** Plan in force; a stored Pro that has expired is marked so the admin can renew it (UC-30 §6). */
export function AdminPlanBadge({ user }: { user: Pick<AdminUserItem, 'plan' | 'effectivePlan'> }) {
  if (user.effectivePlan === 'PRO') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-primary-container text-black font-space text-[11px] font-extrabold border border-black shadow-neo-xs">
        <Crown className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
        PRO
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white text-gray-700 font-space text-[11px] font-extrabold border border-black/40">
      FREE{user.plan === 'PRO' ? ' · Pro hết hạn' : ''}
    </span>
  );
}
