'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listAdminFeedback, type Feedback } from '@/features/feedback';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { feedbackCategoryLabel, feedbackStatusLabel, FEEDBACK_STATUSES } from '../utils/labels';
import styles from '../styles/admin.module.css';
import { AdminFeedbackDrawer } from './AdminFeedbackDrawer';
import { AdminError, AdminPage } from './AdminPage';

/** The API returns at most this many items and has no cursor. */
const LIMIT = 50;
const TONES: Record<string, string> = { OPEN: styles.wait, IN_PROGRESS: styles.run, RESOLVED: styles.good };

export function AdminFeedbackView() {
  const { userId, has } = useAdminAccess();
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<Feedback | null>(null);
  const query = useQuery({
    queryKey: ['admin', userId, 'feedback', status],
    queryFn: () => listAdminFeedback({ status: status || undefined, limit: LIMIT }),
    enabled: has('feedback:read'),
  });
  const items = query.data ?? [];

  return (
    <AdminPage section="feedback" onRefresh={() => void query.refetch()} refreshing={query.isFetching}>
      {query.isError && <AdminError error={query.error} />}
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <label className={styles.field}>
            Trạng thái
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tất cả</option>
              {FEEDBACK_STATUSES.map((code) => <option key={code} value={code}>{feedbackStatusLabel(code)}</option>)}
            </select>
          </label>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Mã</th>
              <th>Loại</th>
              <th>Trạng thái</th>
              <th>Ngày gửi</th>
              <th className={styles.end}><span className="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={5} className={styles.empty}>{query.isPending ? 'Đang tải danh sách góp ý...' : query.isError ? 'Chưa tải được góp ý.' : 'Không có góp ý nào.'}</td></tr>
            ) : items.map((item) => (
              <tr key={item.id}>
                <td data-label="Mã"><code>{item.id.slice(0, 13)}...</code></td>
                <td data-label="Loại">{feedbackCategoryLabel(item.category)}</td>
                <td data-label="Trạng thái"><span className={`${styles.tag} ${TONES[item.status] ?? ''}`}>{feedbackStatusLabel(item.status)}</span></td>
                <td data-label="Ngày gửi">{new Date(item.createdAt).toLocaleDateString('vi-VN')}</td>
                <td className={styles.end}>
                  <button type="button" className={styles.button} onClick={() => setSelected(item)} aria-label={`Xem chi tiết góp ý ${item.id}`}>Mở góp ý</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === LIMIT && <p className={styles.footer}>Chỉ hiện {LIMIT} góp ý mới nhất. Lọc theo trạng thái để xem thêm.</p>}
      </section>
      {selected && (
        <AdminFeedbackDrawer key={selected.id} item={selected} userId={userId} canManage={has('feedback:manage')} onClose={() => setSelected(null)} />
      )}
    </AdminPage>
  );
}
