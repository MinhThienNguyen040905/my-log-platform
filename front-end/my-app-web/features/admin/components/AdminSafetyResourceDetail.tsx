'use client';

import { useState } from 'react';
import Link from 'next/link';
import { SafetyResourceCard } from '@/features/journal';
import { retireSafetyResource, verifySafetyResource, type AdminSafetyResource } from '../api/safety-api';
import { SAFETY_RETIRE_REASONS, safetyResourceHref, safetyResourceTypeLabel } from '../utils/safety-resources';
import type { RunSafetyAction } from '../hooks/useSafetyContent';
import styles from '../styles/admin.module.css';
import { AdminSafetyResourceStatus } from './AdminSafetyResourceStatus';

interface AdminSafetyResourceDetailProps {
  item: AdminSafetyResource;
  items: AdminSafetyResource[];
  busy: boolean;
  run: RunSafetyAction<AdminSafetyResource>;
}

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN') : 'Chưa có');

/** An approved or retired resource: its content cannot be edited any more. */
export function AdminSafetyResourceDetail({ item, items, busy, run }: AdminSafetyResourceDetailProps) {
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const pending = items.find((other) => other.replacesId === item.id && other.status === 'DRAFT');
  const isLast = item.visible && !items.some((other) => other.visible && other.id !== item.id);

  return (
    <>
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className="min-w-0 [overflow-wrap:anywhere]">{item.name}</h2>
          <AdminSafetyResourceStatus item={item} />
        </div>
        <div className={`${styles.pad} grid gap-5 max-w-xl`}>
          <SafetyResourceCard resource={item} />
          <dl className={styles.facts}>
            <dt>Loại</dt><dd>{safetyResourceTypeLabel(item.resourceType)}</dd>
            <dt>Phiên bản</dt><dd>v{item.version}</dd>
            <dt>Kiểm tra gần nhất</dt><dd>{day(item.verifiedAt)}</dd>
            {item.status === 'APPROVED' && <><dt>Cần kiểm tra lại từ</dt><dd>{day(item.verifyDueAt)}</dd></>}
          </dl>
          {item.status === 'APPROVED' && (
            <Link href={pending ? safetyResourceHref(pending.id) : `/admin/safety?view=new&replaces=${item.id}`} className={`${styles.button} justify-self-start`}>
              {pending ? 'Mở bản nháp thay thế' : 'Sửa bằng bản thay thế'}
            </Link>
          )}
        </div>
      </section>

      {item.status === 'APPROVED' && (
        <>
          <section className={styles.panel}>
            <div className={styles.panelHead}><h2>Kiểm tra lại</h2></div>
            <div className={`${styles.pad} grid gap-4`}>
              <p>Mở “Nguồn xác minh” ở trên. Nếu thông tin vẫn đúng, xác nhận để đặt lại hạn 180 ngày.</p>
              <label className="flex items-start gap-2.5">
                <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                <span>Tôi đã đối chiếu thông tin liên hệ với trang chính thức.</span>
              </label>
              <button
                type="button" className={`${styles.button} ${styles.primary} justify-self-start`} disabled={busy || !checked}
                onClick={() => void run(() => verifySafetyResource(item.id, checked), 'Đã ghi nhận thông tin vẫn đúng.').then(() => setChecked(false))}
              >
                Vẫn đúng
              </button>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHead}><h2>Rút nguồn này</h2></div>
            <div className={`${styles.pad} grid gap-4`}>
              <p>Người dùng sẽ không thấy nguồn này nữa.</p>
              {isLast && (
                <p className={styles.error}>Đây là nguồn duy nhất đang hiện. Rút xong, người dùng sẽ không còn liên hệ cụ thể nào.</p>
              )}
              <label className={styles.field}>
                Lý do
                <select value={reason} onChange={(event) => setReason(event.target.value)}>
                  <option value="">Chọn lý do</option>
                  {Object.entries(SAFETY_RETIRE_REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                </select>
              </label>
              <button
                type="button" className={`${styles.button} ${styles.danger} justify-self-start`} disabled={busy || !reason}
                onClick={() => void run(() => retireSafetyResource(item.id, reason), 'Đã rút nguồn hỗ trợ.')}
              >
                Rút khỏi màn hỗ trợ
              </button>
            </div>
          </section>
        </>
      )}
    </>
  );
}
