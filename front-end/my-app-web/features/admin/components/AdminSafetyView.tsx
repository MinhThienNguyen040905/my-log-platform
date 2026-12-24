'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { AdminSafetyResource } from '../api/safety-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useSafetyAction, useSafetyResources, useSafetyStatus } from '../hooks/useSafetyContent';
import { safetyResourceHref } from '../utils/safety-resources';
import styles from '../styles/admin.module.css';
import { AdminError, AdminPage } from './AdminPage';
import { AdminSafetyPolicies, AdminSafetyStatusLine } from './AdminSafetyPolicies';
import { AdminSafetyResourceDetail } from './AdminSafetyResourceDetail';
import { AdminSafetyResourceDraft } from './AdminSafetyResourceDraft';
import { AdminSafetyResourceList } from './AdminSafetyResourceList';

interface AdminSafetyViewProps {
  /** `?item=`: the opened resource. */
  itemId?: string;
  /** `?view=new`: the form for a new resource, or with `?replaces=` for one that takes over from another. */
  creating: boolean;
  replacesId?: string;
}

export function AdminSafetyView({ itemId, creating, replacesId }: AdminSafetyViewProps) {
  const { userId, has } = useAdminAccess();
  const router = useRouter();
  const query = useSafetyResources(userId, has('safety:manage'));
  const status = useSafetyStatus(userId, has('safety:manage'));
  const { busy, error, run, reload } = useSafetyAction<AdminSafetyResource>(userId, (saved) => {
    if (saved.id !== itemId) router.replace(safetyResourceHref(saved.id));
  });
  const items = query.data;
  const item = items?.find((resource) => resource.id === itemId);
  const replaced = items?.find((resource) => resource.id === replacesId);
  const missing = items && ((itemId && !item) || (creating && replacesId && !replaced));
  const showList = !itemId && !creating;

  return (
    <AdminPage section="safety" onRefresh={creating ? undefined : () => void reload()} refreshing={query.isFetching || status.isFetching}>
      {!showList && (
        <Link href="/admin/safety" className={`${styles.button} justify-self-start`}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Về danh sách
        </Link>
      )}
      {query.isError && <AdminError error={query.error} />}
      {error !== null && <AdminError error={error} />}
      {query.isPending && !showList && <p className={styles.note}>Đang tải nguồn hỗ trợ...</p>}
      {missing && <p role="alert" className={styles.error}>Không tìm thấy nguồn hỗ trợ này.</p>}
      {showList && (status.isError ? <AdminError error={status.error} /> : status.data && <AdminSafetyStatusLine status={status.data} />)}
      {showList && <AdminSafetyResourceList items={items} failed={query.isError} />}
      {showList && has('safety:manage') && <AdminSafetyPolicies userId={userId} />}
      {items && !missing && creating && !itemId && <AdminSafetyResourceDraft replaced={replaced} busy={busy} run={run} />}
      {item?.status === 'DRAFT' && (
        <AdminSafetyResourceDraft key={item.id} draft={item} replaced={items?.find(({ id }) => id === item.replacesId)} busy={busy} run={run} />
      )}
      {items && item && item.status !== 'DRAFT' && (
        <AdminSafetyResourceDetail key={item.id} item={item} items={items} busy={busy} run={run} />
      )}
    </AdminPage>
  );
}
