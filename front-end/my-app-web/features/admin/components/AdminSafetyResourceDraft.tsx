'use client';

import { useState } from 'react';
import { phoneLink, SafetyResourceCard } from '@/features/journal';
import {
  approveSafetyResource, createSafetyResource, retireSafetyResource, updateSafetyResource,
  type AdminSafetyResource, type SafetyResourceInput,
} from '../api/safety-api';
import { SAFETY_RESOURCE_TYPES } from '../utils/safety-resources';
import type { RunSafetyAction } from '../hooks/useSafetyContent';
import styles from '../styles/admin.module.css';

interface AdminSafetyResourceDraftProps {
  /** Missing while the draft is not saved yet. */
  draft?: AdminSafetyResource;
  /** The resource this one takes over from; a new draft starts from its content. */
  replaced?: AdminSafetyResource;
  busy: boolean;
  run: RunSafetyAction<AdminSafetyResource>;
}

const isHttps = (value: string) => value.startsWith('https://') && URL.canParse(value);

export function AdminSafetyResourceDraft({ draft, replaced, busy, run }: AdminSafetyResourceDraftProps) {
  const start = draft ?? replaced;
  const [type, setType] = useState(start && start.resourceType in SAFETY_RESOURCE_TYPES ? start.resourceType : 'HOTLINE');
  const [name, setName] = useState(start?.name ?? '');
  const [contact, setContact] = useState(start?.contactValue ?? '');
  const [description, setDescription] = useState(start?.description ?? '');
  const [source, setSource] = useState(start?.sourceUrl ?? '');
  const [checked, setChecked] = useState(false);

  const input: SafetyResourceInput = {
    resourceType: type, name: name.trim(), contactValue: contact.trim() || null,
    description: description.trim() || null, sourceUrl: source.trim(),
  };
  const isPhoneType = type === 'EMERGENCY' || type === 'HOTLINE';
  const problem = !input.name ? 'Cần nhập tên.'
    : !input.contactValue && type !== 'WEBSITE' ? 'Cần nhập thông tin liên hệ.'
    : isPhoneType && !phoneLink(input.contactValue) ? 'Loại này cần đúng một số điện thoại. Có nhiều số thì thêm từng nguồn.'
    : !isHttps(input.sourceUrl) ? 'Trang xác minh phải là địa chỉ bắt đầu bằng https://.' : null;
  const unsaved = !draft || (Object.keys(input) as (keyof SafetyResourceInput)[]).some((key) => input[key] !== draft[key]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || problem || !unsaved) return;
    // What was checked is no longer what will be approved.
    setChecked(false);
    void run(() => (draft ? updateSafetyResource(draft.id, input) : createSafetyResource(input, replaced?.id ?? null)), 'Đã lưu bản nháp.');
  };

  return (
    <>
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>{replaced ? 'Bản thay thế' : draft ? 'Bản nháp' : 'Thêm nguồn hỗ trợ'}</h2>
        </div>
        <form onSubmit={save} className={`${styles.pad} grid gap-4`}>
          {replaced?.status === 'APPROVED' && (
            <p className={styles.box}>Người dùng vẫn thấy “{replaced.name}” cho đến khi bạn duyệt bản này.</p>
          )}
          <label className={styles.field}>
            Loại
            <select value={type} onChange={(event) => setType(event.target.value)}>
              {Object.entries(SAFETY_RESOURCE_TYPES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            Tên
            <input value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className={styles.field}>
            {isPhoneType ? 'Số điện thoại' : type === 'WEBSITE' ? 'Liên hệ (không bắt buộc)' : 'Liên hệ (số điện thoại, email hoặc địa chỉ)'}
            <input value={contact} maxLength={300} inputMode={isPhoneType ? 'tel' : undefined} onChange={(event) => setContact(event.target.value)} />
          </label>
          <label className={styles.field}>
            Mô tả (không bắt buộc)
            <textarea rows={3} value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <label className={styles.field}>
            Trang chính thức để xác minh
            <input type="url" value={source} maxLength={2000} placeholder="https://" onChange={(event) => setSource(event.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={`${styles.button} ${draft ? '' : styles.primary}`} disabled={busy || problem !== null || !unsaved}>
              Lưu bản nháp
            </button>
            {problem && <span className={styles.note}>{problem}</span>}
          </div>
        </form>
      </section>

      <section className={styles.panel} aria-label="Xem trước">
        <div className={styles.panelHead}><h2>Người dùng sẽ thấy</h2></div>
        <div className={`${styles.pad} max-w-xl`}>
          <SafetyResourceCard resource={{ ...input, name: input.name || 'Tên nguồn' }} />
        </div>
      </section>

      {draft && (
        <section className={styles.panel}>
          <div className={styles.panelHead}><h2>Duyệt</h2></div>
          <div className={`${styles.pad} grid gap-4`}>
            {unsaved ? <p role="status" className={styles.box}>Có thay đổi chưa lưu. Hãy lưu bản nháp trước khi duyệt.</p> : (
              <p>Mở <a href={draft.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline break-all">{draft.sourceUrl}</a> và so từng thông tin với bản xem trước.</p>
            )}
            <label className="flex items-start gap-2.5">
              <input type="checkbox" checked={checked} disabled={unsaved} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>Tôi đã đối chiếu thông tin liên hệ với trang chính thức.</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button" className={`${styles.button} ${styles.primary}`} disabled={busy || unsaved || !checked}
                onClick={() => void run(() => approveSafetyResource(draft.id, checked), 'Đã duyệt. Người dùng thấy nguồn này từ bây giờ.')}
              >
                Duyệt và hiện cho người dùng
              </button>
              <button
                type="button" className={`${styles.button} ${styles.danger}`} disabled={busy}
                onClick={() => void run(() => retireSafetyResource(draft.id, 'DRAFT_CANCELLED'), 'Đã hủy bản nháp.')}
              >
                Hủy bản nháp
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
