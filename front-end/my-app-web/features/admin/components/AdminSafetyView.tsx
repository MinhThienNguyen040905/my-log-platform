'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useToast } from '@/providers/ToastProvider';
import type { AdminSafetyResource } from '../api/safety-api';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useSafetyResources } from '../hooks/useSafetyResources';
import { safetyResourceHref } from '../utils/safety-resources';
import styles from '../styles/admin.module.css';
import { AdminError, AdminPage } from './AdminPage';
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

export type RunSafetyAction = (action: () => Promise<AdminSafetyResource>, message: string) => Promise<void>;

export function AdminSafetyView({ itemId, creating, replacesId }: AdminSafetyViewProps) {
  const { userId, has } = useAdminAccess();
  const router = useRouter();
  const client = useQueryClient();
  const { showToast } = useToast();
  const query = useSafetyResources(userId, has('safety:manage'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const items = query.data;
  const item = items?.find((resource) => resource.id === itemId);
  const replaced = items?.find((resource) => resource.id === replacesId);
  const missing = items && ((itemId && !item) || (creating && replacesId && !replaced));
  const showList = !itemId && !creating;

  const run: RunSafetyAction = async (action, message) => {
    setBusy(true);
    setError(null);
    try {
      const saved = await action();
      // Refetched, not patched: approving a replacement also retires the old one.
      await client.invalidateQueries({ queryKey: ['admin', userId, 'safety-resources'] });
      showToast({ title: message, type: 'success' });
      if (saved.id !== itemId) router.replace(safetyResourceHref(saved.id));
    } catch (failure) {
      setError(failure);
      // Refused because the resource changed elsewhere: show what it is now.
      void query.refetch();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminPage section="safety" onRefresh={creating ? undefined : () => void query.refetch()} refreshing={query.isFetching}>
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
      {showList && <AdminSafetyResourceList items={items} failed={query.isError} />}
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
