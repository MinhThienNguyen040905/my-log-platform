'use client';

import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { checkSafetyClassifier, type SafetyPolicy, type SafetyStatus } from '../api/safety-policy-api';
import { useSafetyPolicies, useSafetyStatus } from '../hooks/useSafetyContent';
import { CLASSIFIER_STATE_TEXT, confidenceText, POLICY_STATE_TEXT, POLICY_STATUS_LABELS, safetyPolicyHref } from '../utils/safety-policies';
import styles from '../styles/admin.module.css';
import { AdminError } from './AdminPage';

function Rows({ items }: { items: SafetyPolicy[] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Policy</th>
          <th>Model</th>
          <th>Ngưỡng</th>
          <th>Trạng thái</th>
          <th>Ngày tạo</th>
          <th className={styles.end}><span className="sr-only">Thao tác</span></th>
        </tr>
      </thead>
      <tbody>
        {items.map((policy) => (
          <tr key={policy.id}>
            <td data-label="Policy"><b className="min-w-0 [overflow-wrap:anywhere]">{policy.version}</b></td>
            <td data-label="Model"><span className="min-w-0 [overflow-wrap:anywhere]">{policy.classifierVersion ?? 'Không rõ'}</span></td>
            <td data-label="Ngưỡng">{confidenceText(policy.minConfidence)}</td>
            <td data-label="Trạng thái">
              <span className={`${styles.tag} ${policy.status === 'APPROVED' ? styles.good : ''}`}>{POLICY_STATUS_LABELS[policy.status] ?? policy.status}</span>
            </td>
            <td data-label="Ngày tạo">{new Date(policy.createdAt).toLocaleDateString('vi-VN')}</td>
            <td className={styles.end}>
              <Link href={safetyPolicyHref(policy.id)} className={styles.button} aria-label={`Mở ${policy.version}`}>Mở</Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One sentence at the top of the page: may AI run, and if not, why. */
export function AdminSafetyStatusLine({ status }: { status: SafetyStatus }) {
  const active = status.policyState === 'ACTIVE';
  return (
    <p role="status" className={`${styles.box} ${active ? styles.good : styles.wait}`}>
      {POLICY_STATE_TEXT[status.policyState]}
      {!active && status.waitingEntries > 0 && ` ${status.waitingEntries.toLocaleString('vi-VN')} bài đang chờ.`}
    </p>
  );
}

export function AdminSafetyPolicies({ userId }: { userId: string }) {
  const status = useSafetyStatus(userId, true);
  const query = useSafetyPolicies(userId, true);
  // On demand only: every check is one request to the classifier, and the hour allows ten.
  const check = useMutation({ mutationFn: checkSafetyClassifier });
  const current = query.data?.filter((policy) => policy.status !== 'RETIRED') ?? [];
  const retired = query.data?.filter((policy) => policy.status === 'RETIRED') ?? [];
  const active = status.data?.activePolicy;
  const changed = check.data?.state === 'READY' && active && active.classifierVersion !== check.data.version;

  return (
    <section className={styles.panel} aria-label="Policy an toàn">
      <div className={styles.panelHead}>
        <div>
          <h2>Policy an toàn</h2>
          <p className={styles.note}>Cho phép AI tin kết quả “rủi ro thấp” của classifier. Bài có dấu hiệu nguy cơ cao luôn được chuyển sang màn hỗ trợ.</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => check.mutate()} disabled={check.isPending}>
            {check.isPending ? 'Đang kiểm tra...' : 'Kiểm tra classifier'}
          </button>
          <Link href="/admin/safety?view=new-policy" className={styles.button}>Tạo policy</Link>
        </div>
      </div>
      {(query.isError || check.isError) && <div className={styles.pad}><AdminError error={query.error ?? check.error} /></div>}
      {check.data && (
        <div className={styles.pad} role="status">
          <p>{CLASSIFIER_STATE_TEXT[check.data.state]}{check.data.version && ` Phiên bản: ${check.data.version}.`}</p>
          {changed && <p className={`${styles.error} mt-3`}>Policy không khớp model đang chạy, nên bài mới đang bị chặn. Hãy tạo và duyệt policy mới.</p>}
        </div>
      )}
      {current.length > 0 ? <Rows items={current} /> : (
        <p className={`${styles.pad} ${styles.note}`}>
          {query.data ? 'Không có policy nào đang dùng hay đang soạn.' : query.isError ? 'Chưa tải được danh sách policy.' : 'Đang tải danh sách policy...'}
        </p>
      )}
      {retired.length > 0 && (
        <details className={styles.tableDetails}>
          <summary>Policy đã rút ({retired.length})</summary>
          <Rows items={retired} />
        </details>
      )}
    </section>
  );
}
