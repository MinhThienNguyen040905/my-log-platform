'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { ApiError } from '@/lib/api/client';
import { useToast } from '@/providers/ToastProvider';
import { restoreAdminUser, suspendAdminUser } from '../api/admin-api';
import type { AdminUserItem } from '../api/types';
import { accountStatusLabel } from '../utils/labels';
import styles from '../styles/admin.module.css';
import { AdminPlanBadge } from './AdminPlanBadge';
import { AdminUserActionModal, type AdminUserAction } from './AdminUserActionModal';
import { AdminUserMetadataDrawer } from './AdminUserMetadataDrawer';
import { AdminUserStatusBadge } from './AdminUserStatusBadge';

interface AdminUserTableProps {
  users: AdminUserItem[];
  loading: boolean;
  onRefresh: () => void;
  /** Holds `users:suspend`; without it the table is read-only. */
  canSuspend: boolean;
  /** Holds `users:manage-plan`; shows the plan form in the detail drawer. */
  canManagePlan: boolean;
  /** Holds `usage:read`; offers the usage of one person in the detail drawer. */
  canReadUsage: boolean;
  /** Holds `audit:read`; shows the admin history in the detail drawer. */
  canReadActions: boolean;
  /** Paging controls, inside the table card. */
  footer?: React.ReactNode;
}

export function AdminUserTable({ users, loading, onRefresh, canSuspend, canManagePlan, canReadUsage, canReadActions, footer }: AdminUserTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [action, setAction] = useState<{ type: AdminUserAction; userId: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { showToast } = useToast();

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      showToast({ title: 'Không sao chép được', message: 'Trình duyệt đã chặn thao tác này.', type: 'error' });
    }
  };

  const confirmAction = async (reasonCode: string) => {
    if (!action) return;
    const shortId = `${action.userId.slice(0, 8)}...`;
    try {
      if (action.type === 'SUSPEND') {
        await suspendAdminUser(action.userId, { reasonCode });
        showToast({ title: 'Đã đình chỉ tài khoản', message: `Tài khoản ${shortId} đã bị đăng xuất khỏi mọi thiết bị.`, type: 'success' });
      } else {
        await restoreAdminUser(action.userId, { reasonCode });
        showToast({ title: 'Đã khôi phục tài khoản', message: `Tài khoản ${shortId} đã đăng nhập lại được.`, type: 'success' });
      }
      onRefresh();
    } catch (error) {
      showToast({
        title: 'Thao tác không thành công',
        message: error instanceof ApiError ? error.message : 'Có lỗi xảy ra khi cập nhật trạng thái người dùng.',
        type: 'error',
      });
      // The account changed since the list was loaded.
      if (error instanceof ApiError && error.status === 409) onRefresh();
    }
  };

  const term = searchTerm.trim().toLowerCase();
  const filteredUsers = users.filter((user) =>
    [user.id, user.status, accountStatusLabel(user.status), user.effectivePlan ?? '']
      .some((text) => text.toLowerCase().includes(term)));

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <label className={`${styles.field} flex-1 max-w-md`}>
          Tìm trong danh sách đã tải
          <input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Mã tài khoản, trạng thái hoặc gói" />
        </label>
      </div>

      <table className={styles.table}>
        <thead>
          <tr>
            <th>Mã tài khoản</th>
            <th>Trạng thái</th>
            <th>Gói</th>
            <th>Ngày tạo</th>
            <th>Đăng nhập cuối</th>
            <th className={styles.end}><span className="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          {filteredUsers.length === 0 ? (
            <tr><td colSpan={6} className={styles.empty}>{loading ? 'Đang tải danh sách người dùng...' : 'Không tìm thấy người dùng nào phù hợp.'}</td></tr>
          ) : filteredUsers.map((user) => (
            <tr key={user.id}>
              <td data-label="Mã tài khoản">
                <span className="inline-flex items-center gap-1">
                  <code>{user.id.slice(0, 18)}...</code>
                  <button type="button" onClick={() => void copyId(user.id)} className="p-1.5 cursor-pointer" title="Sao chép toàn bộ mã" aria-label={`Sao chép mã ${user.id}`}>
                    {copiedId === user.id ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </span>
              </td>
              <td data-label="Trạng thái"><AdminUserStatusBadge status={user.status} /></td>
              <td data-label="Gói"><AdminPlanBadge user={user} /></td>
              <td data-label="Ngày tạo">{new Date(user.createdAt).toLocaleDateString('vi-VN')}</td>
              <td data-label="Đăng nhập cuối">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString('vi-VN') : 'Chưa đăng nhập'}</td>
              <td className={styles.end}>
                <span className={styles.actions}>
                  <button type="button" className={styles.button} onClick={() => setSelectedUser(user)}>Chi tiết</button>
                  {canSuspend && user.status === 'ACTIVE' && (
                    <button type="button" className={`${styles.button} ${styles.danger}`} onClick={() => setAction({ type: 'SUSPEND', userId: user.id })}>Đình chỉ</button>
                  )}
                  {canSuspend && user.status === 'SUSPENDED' && (
                    <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => setAction({ type: 'RESTORE', userId: user.id })}>Khôi phục</button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {footer}

      {selectedUser && (
        <AdminUserMetadataDrawer user={selectedUser} canManagePlan={canManagePlan} canReadUsage={canReadUsage} canReadActions={canReadActions} onPlanChanged={onRefresh} onClose={() => setSelectedUser(null)} />
      )}
      {action && (
        <AdminUserActionModal actionType={action.type} userId={action.userId} onClose={() => setAction(null)} onConfirm={confirmAction} />
      )}
    </section>
  );
}
