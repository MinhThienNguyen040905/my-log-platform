'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAdminUserMetadata } from '../api/admin-api';
import type { AdminUserItem } from '../api/types';
import styles from '../styles/admin.module.css';
import { AdminDialog } from './AdminDialog';
import { AdminError } from './AdminPage';
import { AdminPlanBadge } from './AdminPlanBadge';
import { AdminUserActions } from './AdminUserActions';
import { AdminUserPlanForm } from './AdminUserPlanForm';
import { AdminUserStatusBadge } from './AdminUserStatusBadge';
import { AdminUserUsage } from './AdminUserUsage';

interface AdminUserMetadataDrawerProps {
  /** Row the drawer was opened from; shown until fresh metadata arrives. */
  user: AdminUserItem;
  onClose: () => void;
  /** Holds `users:manage-plan`; without it the plan is read-only. */
  canManagePlan: boolean;
  /** Holds `usage:read`. */
  canReadUsage: boolean;
  /** Holds `audit:read`. */
  canReadActions: boolean;
  /** Called after the plan changed, so the list can refresh. */
  onPlanChanged: () => void;
}

const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN');

export function AdminUserMetadataDrawer({ user, onClose, canManagePlan, canReadUsage, canReadActions, onPlanChanged }: AdminUserMetadataDrawerProps) {
  const [usageOpen, setUsageOpen] = useState(false);
  const query = useQuery({
    queryKey: ['admin', 'user-metadata', user.id],
    queryFn: () => fetchAdminUserMetadata(user.id),
  });
  const current = query.data ?? user;
  const deleting = ['DELETION_PENDING', 'DELETED'].includes(current.status);

  return (
    <AdminDialog variant="drawer" title="Chi tiết tài khoản" subtitle={<code>{current.id}</code>} closeLabel="Đóng bảng chi tiết" onClose={onClose}>
      {query.isError && <AdminError error={query.error} />}
      <dl className={styles.facts}>
        <dt>Trạng thái</dt>
        <dd><AdminUserStatusBadge status={current.status} /></dd>
        <dt>Ngày tạo</dt>
        <dd>{dateTime(current.createdAt)}</dd>
        <dt>Đăng nhập cuối</dt>
        <dd>{current.lastLoginAt ? dateTime(current.lastLoginAt) : 'Chưa đăng nhập'}</dd>
      </dl>
      <dl className={styles.facts} data-testid="admin-user-plan">
        <dt>Gói đang dùng</dt>
        <dd><AdminPlanBadge user={current} /></dd>
        {current.plan === 'PRO' && (
          <>
            <dt>Hết hạn</dt>
            <dd>{current.planExpiresAt ? dateTime(current.planExpiresAt) : 'Không thời hạn'}</dd>
          </>
        )}
      </dl>
      {canManagePlan && !deleting && (
        <AdminUserPlanForm
          key={`${current.id}-${current.version}`}
          user={current}
          onChanged={() => { void query.refetch(); onPlanChanged(); }}
        />
      )}
      {canReadUsage && (usageOpen ? <AdminUserUsage userId={current.id} days={7} /> : (
        <button type="button" className={`${styles.button} justify-self-start`} onClick={() => setUsageOpen(true)}>
          Xem mức sử dụng 7 ngày
        </button>
      ))}
      {canReadActions && <AdminUserActions key={current.version} userId={current.id} />}
      {deleting && <p className={styles.box}>Tài khoản đang được xóa theo yêu cầu của người dùng, nên không thể khôi phục hay đổi gói.</p>}
      <p className={styles.note}>Trang quản trị không hiện email, hồ sơ hay nội dung nhật ký của người dùng.</p>
    </AdminDialog>
  );
}
