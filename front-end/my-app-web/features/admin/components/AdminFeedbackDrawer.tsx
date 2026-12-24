'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminFeedback, updateAdminFeedback, type Feedback } from '@/features/feedback';
import { ApiError } from '@/lib/api/client';
import { useToast } from '@/providers/ToastProvider';
import { feedbackCategoryLabel, feedbackStatusLabel, FEEDBACK_STATUSES } from '../utils/labels';
import styles from '../styles/admin.module.css';
import { AdminDialog } from './AdminDialog';

interface AdminFeedbackDrawerProps {
  /** Row the drawer was opened from; shown until the fresh item arrives. */
  item: Feedback;
  userId: string;
  /** Holds `feedback:manage`; without it the detail is read-only. */
  canManage: boolean;
  onClose: () => void;
}

export function AdminFeedbackDrawer({ item, userId, canManage, onClose }: AdminFeedbackDrawerProps) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const queryKey = ['admin', userId, 'feedback-detail', item.id];
  const { data: current = item } = useQuery({ queryKey, queryFn: () => getAdminFeedback(item.id) });
  const [chosen, setChosen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      // No assignee: there is a single admin, and null keeps the stored value (UC-26 §5).
      const updated = await updateAdminFeedback(current.id, current.version, { status: chosen ?? current.status, assignedTo: null });
      client.setQueryData(queryKey, updated);
      setChosen(null);
      await client.invalidateQueries({ queryKey: ['admin', userId, 'feedback'] });
      showToast({ title: 'Đã cập nhật góp ý', message: `Góp ý đã chuyển sang ${feedbackStatusLabel(updated.status)}.`, type: 'success' });
    } catch (error) {
      showToast({
        title: 'Cập nhật thất bại',
        message: error instanceof ApiError ? error.message : 'Không thể cập nhật góp ý. Vui lòng thử lại.',
        type: 'error',
      });
      // Someone changed it since: load the current version so the next save can succeed.
      if (error instanceof ApiError && error.status === 409) await client.invalidateQueries({ queryKey });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog variant="drawer" title="Góp ý" subtitle={<code>{current.id}</code>} closeLabel="Đóng góp ý" onClose={onClose}>
      <p className={`${styles.box} whitespace-pre-wrap text-base`}>{current.message}</p>
      <dl className={styles.facts}>
        <dt>Loại</dt>
        <dd>{feedbackCategoryLabel(current.category)}</dd>
        <dt>Trạng thái</dt>
        <dd>{feedbackStatusLabel(current.status)}</dd>
        <dt>Gửi lúc</dt>
        <dd>{new Date(current.createdAt).toLocaleString('vi-VN')}</dd>
        <dt>Người gửi</dt>
        <dd>{current.userId ? `${current.userId.slice(0, 13)}...` : 'Tài khoản đã xóa'}</dd>
      </dl>
      {canManage && (
        <form onSubmit={submit} className="grid gap-3">
          <label className={styles.field}>
            Trạng thái mới
            <select value={chosen ?? current.status} onChange={(event) => setChosen(event.target.value)} aria-label="Trạng thái xử lý góp ý">
              {FEEDBACK_STATUSES.map((code) => <option key={code} value={code}>{feedbackStatusLabel(code)}</option>)}
            </select>
          </label>
          <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu cập nhật'}</button>
        </form>
      )}
    </AdminDialog>
  );
}
