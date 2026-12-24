'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { SafetyPolicy } from '../api/safety-policy-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useSafetyAction, useSafetyPolicies } from '../hooks/useSafetyContent';
import { safetyPolicyHref } from '../utils/safety-policies';
import styles from '../styles/admin.module.css';
import { AdminError, AdminPage } from './AdminPage';
import { AdminSafetyPolicyDetail } from './AdminSafetyPolicyDetail';
import { AdminSafetyPolicyForm } from './AdminSafetyPolicyForm';

/** `?policy=` opens one policy; without it, the form for a new draft (`?view=new-policy`). */
export function AdminSafetyPolicyView({ policyId }: { policyId?: string }) {
  const { userId, has } = useAdminAccess();
  const router = useRouter();
  const query = useSafetyPolicies(userId, has('safety:manage'));
  const { busy, error, run, reload } = useSafetyAction<SafetyPolicy>(userId, (saved) => {
    if (saved.id !== policyId) router.replace(safetyPolicyHref(saved.id));
  });
  const policy = query.data?.find((item) => item.id === policyId);

  return (
    <AdminPage section="safety" onRefresh={policyId ? () => void reload() : undefined} refreshing={query.isFetching}>
      <Link href="/admin/safety" className={`${styles.button} justify-self-start`}>
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Về danh sách
      </Link>
      {query.isError && <AdminError error={query.error} />}
      {error !== null && <AdminError error={error} />}
      {!policyId && <AdminSafetyPolicyForm busy={busy} run={run} />}
      {policyId && query.isPending && <p className={styles.note}>Đang tải policy...</p>}
      {policyId && query.data && !policy && <p role="alert" className={styles.error}>Không tìm thấy policy này.</p>}
      {policy && <AdminSafetyPolicyDetail policy={policy} userId={userId} busy={busy} run={run} />}
    </AdminPage>
  );
}
