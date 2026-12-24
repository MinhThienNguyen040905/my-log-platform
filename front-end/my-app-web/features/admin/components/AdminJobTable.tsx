'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { useToast } from '@/providers/ToastProvider';
import { retryAdminJob } from '../api/admin-api';
import type { AdminJobItem } from '../api/types';
import { jobErrorLabel, jobStatusLabel, jobTypeLabel } from '../utils/labels';
import styles from '../styles/admin.module.css';

/** Job statuses as the backend stores them (ai_jobs, V8). */
const JOB_STATUSES = ['PENDING', 'RETRY_WAIT', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'DEAD'];
const TONES: Record<string, string> = {
  PENDING: styles.wait, RETRY_WAIT: styles.wait, PROCESSING: styles.run,
  SUCCEEDED: styles.good, FAILED: styles.bad, DEAD: styles.bad,
};

/** Only a journal analysis that ran out of attempts because the provider was down can be retried by an admin. */
function isRetryable(job: AdminJobItem): boolean {
  return job.status === 'DEAD' && job.errorCode === 'PROVIDER_UNAVAILABLE' && job.type === 'JOURNAL_ANALYSIS';
}

interface AdminJobTableProps {
  jobs: AdminJobItem[];
  /** Status filter to start with; anything unknown means all. */
  initialStatus?: string;
  loading: boolean;
  onRefresh: () => void;
  /** Holds `jobs:retry`. */
  canRetry: boolean;
  /** Paging controls, inside the table card. */
  footer?: React.ReactNode;
}

export function AdminJobTable({ jobs, initialStatus, loading, onRefresh, canRetry, footer }: AdminJobTableProps) {
  const [status, setStatus] = useState(initialStatus && JOB_STATUSES.includes(initialStatus) ? initialStatus : '');
  const [searchTerm, setSearchTerm] = useState('');
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const { showToast } = useToast();

  const handleRetry = async (jobId: string) => {
    setRetryingJobId(jobId);
    try {
      if (!await retryAdminJob(jobId)) throw new Error('Retry failed');
      showToast({ title: 'Đã đưa vào hàng đợi', message: `Tác vụ ${jobId.slice(0, 8)}... sẽ được chạy lại.`, type: 'success' });
      onRefresh();
    } catch (error) {
      const conflict = error instanceof ApiError && error.status === 409;
      showToast({
        title: 'Không thử lại được',
        message: conflict ? 'Tác vụ này hiện không thể thử lại.' : 'Vui lòng thử lại sau.',
        type: 'error',
      });
      if (conflict) onRefresh();
    } finally {
      setRetryingJobId(null);
    }
  };

  const term = searchTerm.trim().toLowerCase();
  const filteredJobs = jobs.filter((job) => (!status || job.status === status)
    && [job.id, job.type, jobTypeLabel(job.type), job.errorCode ?? '', job.errorCode ? jobErrorLabel(job.errorCode) : '']
      .some((text) => text.toLowerCase().includes(term)));

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div className={`${styles.fields} flex-1`}>
          <label className={styles.field}>
            Trạng thái
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tất cả</option>
              {JOB_STATUSES.map((code) => <option key={code} value={code}>{jobStatusLabel(code)}</option>)}
            </select>
          </label>
          <label className={`${styles.field} flex-1 max-w-md`}>
            Tìm trong danh sách đã tải
            <input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Loại, mã tác vụ hoặc lỗi" />
          </label>
        </div>
      </div>

      <table className={styles.table}>
        <thead>
          <tr>
            <th>Tác vụ</th>
            <th>Trạng thái</th>
            <th>Lỗi</th>
            <th className={styles.end}>Số lần thử</th>
            <th>Tạo lúc</th>
            <th className={styles.end}><span className="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          {filteredJobs.length === 0 ? (
            <tr><td colSpan={6} className={styles.empty}>{loading ? 'Đang tải danh sách tác vụ...' : 'Không có tác vụ nào phù hợp.'}</td></tr>
          ) : filteredJobs.map((job) => (
            <tr key={job.id}>
              <td data-label="Tác vụ">
                <span className="grid">
                  <b>{jobTypeLabel(job.type)}</b>
                  <span className={styles.note} title={job.id}>
                    {job.userId ? `Người dùng ${job.userId.slice(0, 13)}...` : 'Không gắn người dùng'}
                  </span>
                </span>
              </td>
              <td data-label="Trạng thái"><span className={`${styles.tag} ${TONES[job.status] ?? ''}`}>{jobStatusLabel(job.status)}</span></td>
              <td data-label="Lỗi">{job.errorCode ? <span title={job.errorCode}>{jobErrorLabel(job.errorCode)}</span> : 'Không có'}</td>
              <td data-label="Số lần thử" className={styles.end}>{job.attempt}</td>
              <td data-label="Tạo lúc">{new Date(job.createdAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</td>
              <td className={styles.end}>
                {canRetry && isRetryable(job) ? (
                  <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => void handleRetry(job.id)} disabled={retryingJobId === job.id}>
                    {retryingJobId === job.id ? 'Đang gửi...' : 'Thử lại'}
                  </button>
                ) : ['FAILED', 'DEAD'].includes(job.status) && <span className={styles.note}>Không thể thử lại</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {footer}
    </section>
  );
}
