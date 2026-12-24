'use client';

import { useState } from 'react';
import { Archive, CheckCircle2, Send, XCircle } from 'lucide-react';
import {
  approveKnowledgeVersion, archiveKnowledgeVersion, createKnowledgeVersion, rejectKnowledgeVersion,
  submitKnowledgeVersion, updateKnowledgeDraft, type KnowledgeVersion,
} from '../api/admin-knowledge';
import { BUTTON, FIELD, INPUT, REASON_LABELS } from '../utils/admin-knowledge';

const REASON_CODES = ['INACCURATE_SOURCE', 'POLICY_MISMATCH', 'OUTDATED_CONTENT'];

interface KnowledgeVersionEditorProps {
  current: KnowledgeVersion;
  /** Another version of the same article that is approved; only one can be. */
  approvedVersion?: number;
  busy: boolean;
  canWrite: boolean;
  canReview: boolean;
  run: (action: () => Promise<KnowledgeVersion>, message: string) => Promise<void>;
}

export function KnowledgeVersionEditor({ current, approvedVersion, busy, canWrite, canReview, run }: KnowledgeVersionEditorProps) {
  const [title, setTitle] = useState(current.title);
  const [content, setContent] = useState(current.content);
  const [reasonCode, setReasonCode] = useState('OUTDATED_CONTENT');
  /** The admin confirms having checked the article before approving it (UC-27). */
  const [checked, setChecked] = useState(false);
  const { itemId, version, status } = current;
  const input = { title: title.trim(), content: content.trim() };
  // Submit and review act on the saved text, so unsaved changes would be lost without a word.
  const unsaved = input.title !== current.title || input.content !== current.content;
  const reviewable = canReview && (status === 'IN_REVIEW' || status === 'APPROVED');

  return (
    <>
      <label className={FIELD}>
        <span>Tiêu đề phiên bản</span>
        <input
          type="text" value={title} maxLength={300} readOnly={!canWrite} onChange={(event) => setTitle(event.target.value)}
          aria-label="Chỉnh sửa tiêu đề phiên bản" className={INPUT}
        />
      </label>
      <label className={FIELD}>
        <span>Nội dung phiên bản</span>
        <textarea
          rows={16} value={content} readOnly={!canWrite} onChange={(event) => setContent(event.target.value)}
          aria-label="Chỉnh sửa nội dung phiên bản" className={INPUT}
        />
      </label>
      {unsaved && (
        <p role="status" className="rounded-2xl bg-amber-100 px-4 py-3 text-amber-950">
          {status === 'DRAFT'
            ? 'Có thay đổi chưa lưu. Hãy cập nhật bản nháp trước khi gửi duyệt.'
            : 'Phiên bản này không sửa trực tiếp được. Hãy tạo phiên bản mới để giữ các thay đổi.'}
        </p>
      )}

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          {status === 'DRAFT' && (
            <>
              <button
                type="button" disabled={busy || !unsaved} className={`${BUTTON} bg-paper-warm`}
                onClick={() => void run(() => updateKnowledgeDraft(itemId, version, input), 'Đã lưu cập nhật bản nháp.')}
              >
                Cập nhật bản nháp
              </button>
              <button
                type="button" disabled={busy || unsaved} className={`${BUTTON} bg-primary-container`}
                onClick={() => void run(() => submitKnowledgeVersion(itemId, version), 'Đã gửi phiên bản sang trạng thái chờ duyệt.')}
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                Gửi duyệt
              </button>
            </>
          )}
          <button
            type="button" disabled={busy} className={`${BUTTON} bg-paper-warm`}
            onClick={() => void run(() => createKnowledgeVersion(itemId, input), 'Đã tạo phiên bản nháp tiếp theo.')}
          >
            Tạo phiên bản mới
          </button>
        </div>
      )}

      {reviewable && (
        <div className="flex flex-col gap-3 border-t border-[var(--admin-line)] pt-4">
          {status === 'IN_REVIEW' && approvedVersion !== undefined && (
            <p className="rounded-2xl bg-amber-100 px-4 py-3 text-amber-950">
              Bản v{approvedVersion} đang được duyệt để dùng. Hãy mở và lưu trữ bản đó trước khi phê duyệt bản này.
            </p>
          )}
          {status === 'IN_REVIEW' && (
            <label className="flex items-start gap-2.5">
              <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>Tôi đã đọc lại nội dung và kiểm tra nguồn.</span>
            </label>
          )}
          <label className={FIELD}>
            <span>Lý do (dùng khi từ chối hoặc lưu trữ)</span>
            <select value={reasonCode} onChange={(event) => setReasonCode(event.target.value)} aria-label="Mã lý do từ chối hoặc lưu trữ" className={INPUT}>
              {REASON_CODES.map((code) => <option key={code} value={code}>{REASON_LABELS[code]}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {status === 'IN_REVIEW' ? (
              <>
                <button
                  type="button" disabled={busy || unsaved || !checked || approvedVersion !== undefined} className={`${BUTTON} bg-primary-container`}
                  onClick={() => void run(() => approveKnowledgeVersion(itemId, version, checked), 'Đã phê duyệt phiên bản.')}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Phê duyệt
                </button>
                <button
                  type="button" disabled={busy || unsaved} className={`${BUTTON} bg-rose-100 text-rose-900`}
                  onClick={() => void run(() => rejectKnowledgeVersion(itemId, version, reasonCode), 'Đã từ chối phiên bản.')}
                >
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  Từ chối
                </button>
              </>
            ) : (
              <button
                type="button" disabled={busy || unsaved} className={`${BUTTON} bg-amber-100 text-amber-950`}
                onClick={() => void run(() => archiveKnowledgeVersion(itemId, version, reasonCode), 'Đã lưu trữ phiên bản.')}
              >
                <Archive className="w-4 h-4" aria-hidden="true" />
                Lưu trữ
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
