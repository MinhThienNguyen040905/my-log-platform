'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchSystemJobs } from '../api/admin-api';
import { systemJobErrorLabel, systemJobStateLabel, systemJobTypeLabel } from '../utils/labels';
import styles from '../styles/admin.module.css';
import { AdminError } from './AdminPage';

const TYPES: Record<string, string> = {
  EXPORT: 'Gom dữ liệu thành tệp để người dùng tải về',
  REPORT: 'Tổng hợp tuần hoặc tháng vừa qua',
  DELETION: 'Dọn dữ liệu sau 7 ngày chờ',
  OUTBOX: 'Kiểm tra an toàn rồi chuyển bài sang bước phân tích',
  ASSET_FILE: 'Xóa tệp ảnh khỏi kho lưu trữ',
};
const STATES = ['SCHEDULED', 'WAITING', 'RUNNING', 'RETRYING', 'STUCK', 'FAILED', 'DONE', 'CANCELLED'];
const TONES: Record<string, string> = {
  WAITING: styles.wait, RETRYING: styles.wait, RUNNING: styles.run,
  DONE: styles.good, STUCK: styles.bad, FAILED: styles.bad,
};
const time = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** Exports, reports, account deletions, outbox events and image files (UC-25). Read-only: the workers retry on their own. */
export function AdminSystemJobs({ userId, initialState }: { userId: string; initialState?: string }) {
  const [type, setType] = useState('');
  const [state, setState] = useState(initialState && ['ATTENTION', ...STATES].includes(initialState) ? initialState : '');
  const query = useInfiniteQuery({
    queryKey: ['admin', userId, 'system-jobs', type, state],
    queryFn: ({ pageParam }) => fetchSystemJobs({ type, state }, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const jobs = query.data?.pages.flatMap((page) => page.items) ?? [];

  if (query.isLoadingError) return <AdminError error={query.error} />;
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div className={styles.fields}>
          <label className={styles.field}>
            Loại
            <select value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">Tất cả</option>
              {Object.keys(TYPES).map((code) => <option key={code} value={code}>{systemJobTypeLabel(code)}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            Trạng thái
            <select value={state} onChange={(event) => setState(event.target.value)}>
              <option value="">Tất cả</option>
              <option value="ATTENTION">Cần chú ý</option>
              {STATES.map((code) => <option key={code} value={code}>{systemJobStateLabel(code)}</option>)}
            </select>
          </label>
        </div>
        <p className={`${styles.note} max-w-md`}>
          Bị kẹt là việc trễ hơn 1 giờ, hoặc xóa tài khoản, xóa tệp ảnh đã lỗi từ 5 lần. Hệ thống tự thử lại nên trang này chỉ để theo dõi.
        </p>
      </div>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Tác vụ</th>
            <th>Trạng thái</th>
            <th>Lỗi</th>
            <th className={styles.end}>Số lần chạy</th>
            <th>Tạo lúc</th>
            <th>Chạy tiếp lúc</th>
          </tr>
        </thead>
        <tbody>
          {jobs.length === 0 ? (
            <tr><td colSpan={6} className={styles.empty}>{query.isPending ? 'Đang tải danh sách tác vụ...' : 'Không có tác vụ nào phù hợp.'}</td></tr>
          ) : jobs.map((job) => (
            <tr key={job.id}>
              <td data-label="Tác vụ">
                <span className="grid">
                  <b title={TYPES[job.type]}>{systemJobTypeLabel(job.type)}</b>
                  <span className={styles.note} title={job.id}>
                    {job.userId ? `Người dùng ${job.userId.slice(0, 13)}...` : 'Không gắn người dùng'}
                  </span>
                </span>
              </td>
              <td data-label="Trạng thái"><span className={`${styles.tag} ${TONES[job.state] ?? ''}`}>{systemJobStateLabel(job.state)}</span></td>
              <td data-label="Lỗi">{job.errorCode ? <span title={job.errorCode}>{systemJobErrorLabel(job.errorCode)}</span> : 'Không có'}</td>
              <td data-label="Số lần chạy" className={styles.end}>{job.attempt}</td>
              <td data-label="Tạo lúc">{time(job.createdAt)}</td>
              <td data-label="Chạy tiếp lúc">{job.nextRunAt ? time(job.nextRunAt) : 'Không có'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {jobs.length > 0 && (
        <div className={styles.footer}>
          <p>{query.hasNextPage ? `Đã tải ${jobs.length} dòng.` : `Đã tải hết ${jobs.length} dòng.`}</p>
          {query.isFetchNextPageError && <p role="alert" className="text-red-800">Không tải thêm được. Vui lòng thử lại.</p>}
          {query.hasNextPage && (
            <button type="button" className={styles.button} onClick={() => void query.fetchNextPage()} disabled={query.isFetching}>
              {query.isFetching ? 'Đang tải...' : 'Tải thêm'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
