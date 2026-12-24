'use client';

import React, { useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  FilePlus2,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import {
  approveKnowledgeVersion,
  archiveKnowledgeVersion,
  createKnowledgeItem,
  createKnowledgeVersion,
  getKnowledgeVersion,
  rejectKnowledgeVersion,
  submitKnowledgeVersion,
  updateKnowledgeDraft,
  type KnowledgeVersion,
} from '../api/admin-knowledge';
import { TOPIC_GROUPS } from '../utils/topic-options';

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Bản nháp',
  IN_REVIEW: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Bị từ chối',
  ARCHIVED: 'Lưu trữ',
};
const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;
const REASON_CODES = [
  { value: 'INACCURATE_SOURCE', label: 'Nguồn chưa chính xác' },
  { value: 'POLICY_MISMATCH', label: 'Chưa đúng chính sách an toàn' },
  { value: 'OUTDATED_CONTENT', label: 'Nội dung đã cũ' },
] as const;

// Rendered inside the admin shell, which provides the --admin-* variables.
const CARD = 'flex min-w-0 flex-col gap-4 rounded-[22px] bg-white p-5 text-sm shadow-[var(--admin-shadow)]';
const FIELD = 'flex min-w-0 flex-col gap-1 text-sm font-semibold';
const INPUT = 'w-full min-h-11 rounded-[14px] border border-[var(--admin-edge)] bg-white px-3.5 py-2 text-base font-normal';
const BUTTON = 'inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-full px-4 py-1.5 font-space text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/** `canWrite` holds `knowledge:write` (create, edit, submit); `canReview` holds `knowledge:review` (approve, reject, archive). */
export function AdminKnowledgePanel({ canWrite, canReview }: { canWrite: boolean; canReview: boolean }) {
  // Lookup existing item/version
  const [lookupItemId, setLookupItemId] = useState('');
  const [lookupVersion, setLookupVersion] = useState<number>(1);

  // Create new item form
  const [slug, setSlug] = useState('');
  const [topicCode, setTopicCode] = useState<string>('SELF_CARE');
  const [locale, setLocale] = useState<string>('vi');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [ownerTeam, setOwnerTeam] = useState('wellness-editorial');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  // Active version state & editing
  const [current, setCurrent] = useState<KnowledgeVersion | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [reasonCode, setReasonCode] = useState<string>('OUTDATED_CONTENT');

  /** The admin confirms having checked the article before approving it (UC-27). */
  const [checked, setChecked] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const syncCurrent = (ver: KnowledgeVersion, message: string) => {
    setCurrent(ver);
    setLookupItemId(ver.itemId);
    setLookupVersion(ver.version);
    setEditTitle(ver.title);
    setEditContent(ver.content);
    setChecked(false);
    setNotice(message);
    setError(null);
  };

  const handleCreateItem = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createKnowledgeItem({
        slug: slug.trim().toLowerCase(),
        topicCode,
        locale,
        sourceName: sourceName.trim(),
        sourceUrl: sourceUrl.trim() || null,
        ownerTeam: ownerTeam.trim(),
        title: title.trim(),
        content: content.trim(),
      });
      syncCurrent(created, `Đã tạo mục kiến thức mới (v${created.version}, ${statusLabel(created.status).toLowerCase()}).`);
      setSlug('');
      setTitle('');
      setContent('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tạo mục kiến thức. Kiểm tra slug (chữ thường, gạch ngang) và các trường bắt buộc.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLookup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lookupItemId.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const found = await getKnowledgeVersion(lookupItemId.trim(), lookupVersion);
      syncCurrent(found, `Đã tải phiên bản v${found.version} (${statusLabel(found.status).toLowerCase()}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tìm thấy phiên bản kiến thức.');
    } finally {
      setBusy(false);
    }
  };

  const runVersionAction = async (
    action: () => Promise<KnowledgeVersion>,
    successMsg: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await action();
      syncCurrent(updated, successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác không thành công.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Cột trái: Tạo mục kiến thức mới */}
      {canWrite && (
      <form
        onSubmit={(e) => void handleCreateItem(e)}
        aria-label="Tạo mục kiến thức mới"
        className={`${CARD} lg:col-span-6`}
      >
        <div className="flex items-center gap-2">
          <FilePlus2 className="w-4 h-4" aria-hidden="true" />
          <h2 className="font-space text-lg font-semibold">
            Viết bài mới
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className={FIELD}>
            <span>Slug định danh (a-z0-9-)</span>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              required
              placeholder="vd: hieu-ve-giac-ngu-sau"
              aria-label="Slug định danh"
              className={INPUT}
            />
          </label>

          <label className={FIELD}>
            <span>Chủ đề</span>
            <select
              value={topicCode}
              onChange={(e) => setTopicCode(e.target.value)}
              aria-label="Chủ đề kiến thức"
              className={INPUT}
            >
              {TOPIC_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.topics.map(([code, name]) => (
                    <option key={code} value={code}>{name} ({code})</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className={FIELD}>
            <span>Ngôn ngữ (Locale)</span>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value)}
              aria-label="Ngôn ngữ tài liệu"
              className={INPUT}
            >
              <option value="vi">vi</option>
              <option value="vi-VN">vi-VN</option>
              <option value="en-US">en-US</option>
              <option value="en">en</option>
            </select>
          </label>

          <label className={FIELD}>
            <span>Tên nguồn trích dẫn</span>
            <input
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              required
              placeholder="VD: Cẩm nang Chánh niệm"
              aria-label="Tên nguồn trích dẫn"
              className={INPUT}
            />
          </label>

          <label className={FIELD}>
            <span>Nhóm phụ trách</span>
            <input
              type="text"
              value={ownerTeam}
              onChange={(e) => setOwnerTeam(e.target.value)}
              required
              aria-label="Nhóm phụ trách"
              className={INPUT}
            />
          </label>
        </div>

        <label className={FIELD}>
          <span>URL nguồn (tùy chọn, https://...)</span>
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://example.org/sleep-hygiene"
            aria-label="URL nguồn"
            className={INPUT}
          />
        </label>

        <label className={FIELD}>
          <span>Tiêu đề phiên bản</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="Tiêu đề tài liệu kiến thức"
            aria-label="Tiêu đề phiên bản"
            className={INPUT}
          />
        </label>

        <label className={FIELD}>
          <span>Nội dung kiến thức</span>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
            placeholder="Nội dung đã biên tập chuẩn bị cho quy trình duyệt và chia đoạn (chunking)..."
            aria-label="Nội dung kiến thức"
            className={INPUT}
          />
        </label>

        <button
          type="submit"
          disabled={busy}
          className={`${BUTTON} bg-primary-container`}
        >
          {busy ? 'Đang xử lý...' : 'Tạo bản nháp kiến thức'}
        </button>
      </form>
      )}

      {/* Cột phải: Tra cứu & Quy trình duyệt phiên bản */}
      <div className="lg:col-span-6 flex flex-col gap-4">
        <form
          onSubmit={(e) => void handleLookup(e)}
          aria-label="Tra cứu phiên bản kiến thức"
          className={CARD}
        >
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4" aria-hidden="true" />
            <h2 className="font-space text-lg font-semibold">
              Mở bài đã có
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className={`${FIELD} sm:col-span-2`}>
              <span>Mã bài viết (UUID)</span>
              <input
                type="text"
                value={lookupItemId}
                onChange={(e) => setLookupItemId(e.target.value)}
                required
                placeholder="UUID của mục kiến thức"
                aria-label="UUID mục kiến thức"
                className={INPUT}
              />
            </label>

            <label className={FIELD}>
              <span>Phiên bản</span>
              <input
                type="number"
                min={1}
                value={lookupVersion}
                onChange={(e) => setLookupVersion(Number(e.target.value) || 1)}
                aria-label="Số phiên bản"
                className={INPUT}
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className={`${BUTTON} bg-paper-warm`}
            >
              Tải phiên bản
            </button>
          </div>
        </form>

        {error && (
          <p role="alert" className="rounded-2xl bg-[var(--admin-danger-bg)] px-4 py-3 text-sm text-[var(--admin-danger)]">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-2xl bg-lime-100 px-4 py-3 text-sm text-lime-900">
            {notice}
          </p>
        )}

        {current && (
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-line)] pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span className="font-space font-semibold text-base break-words">
                  {current.slug} · v{current.version}
                </span>
              </div>
              <span className="rounded-full bg-paper-warm px-3 py-0.5 text-[13px] font-bold">
                {statusLabel(current.status)}
              </span>
            </div>

            <div className="grid gap-1 rounded-2xl bg-paper-warm px-4 py-3 text-sm break-words">
              <div>Mã: {current.itemId}</div>
              <div>Chủ đề: {current.topicCode} ({current.locale})</div>
            </div>

            <label className={FIELD}>
              <span>Tiêu đề phiên bản</span>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                aria-label="Chỉnh sửa tiêu đề phiên bản"
                className={INPUT}
              />
            </label>

            <label className={FIELD}>
              <span>Nội dung phiên bản</span>
              <textarea
                rows={4}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                aria-label="Chỉnh sửa nội dung phiên bản"
                className={INPUT}
              />
            </label>

            {/* Nhóm nút chỉnh sửa Draft / tạo Version mới */}
            {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              {current.status === 'DRAFT' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runVersionAction(
                        () =>
                          updateKnowledgeDraft(current.itemId, current.version, {
                            title: editTitle.trim(),
                            content: editContent.trim(),
                          }),
                        'Đã lưu cập nhật bản nháp.',
                      )
                    }
                    className={`${BUTTON} bg-paper-warm`}
                  >
                    Cập nhật bản nháp
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runVersionAction(
                        () => submitKnowledgeVersion(current.itemId, current.version),
                        'Đã gửi phiên bản sang trạng thái chờ duyệt.',
                      )
                    }
                    className={`${BUTTON} bg-primary-container`}
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>Gửi duyệt</span>
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runVersionAction(
                    () =>
                      createKnowledgeVersion(current.itemId, {
                        title: editTitle.trim(),
                        content: editContent.trim(),
                      }),
                    'Đã tạo phiên bản nháp tiếp theo.',
                  )
                }
                className={`${BUTTON} bg-paper-warm`}
              >
                + Tạo phiên bản mới
              </button>
            </div>
            )}

            {/* Nhóm nút Duyệt / Từ chối / Lưu trữ */}
            {canReview && (current.status === 'IN_REVIEW' || current.status === 'APPROVED') && (
              <div className="border-t border-[var(--admin-line)] pt-4 flex flex-col gap-2.5">
                <label className={FIELD}>
                  <span>Lý do (dùng khi từ chối hoặc lưu trữ)</span>
                  <select
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                    aria-label="Mã lý do từ chối hoặc lưu trữ"
                    className={INPUT}
                  >
                    {REASON_CODES.map((rc) => (
                      <option key={rc.value} value={rc.value}>
                        {rc.label}
                      </option>
                    ))}
                  </select>
                </label>

                {current.status === 'IN_REVIEW' && (
                  <label className="flex items-start gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setChecked(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0"
                    />
                    <span>Tôi đã đọc lại nội dung và kiểm tra nguồn.</span>
                  </label>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {current.status === 'IN_REVIEW' && (
                    <>
                      <button
                        type="button"
                        disabled={busy || !checked}
                        onClick={() =>
                          void runVersionAction(
                            () => approveKnowledgeVersion(current.itemId, current.version, checked),
                            'Đã phê duyệt phiên bản.',
                          )
                        }
                        className={`${BUTTON} bg-primary-container`}
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Phê duyệt</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runVersionAction(
                            () =>
                              rejectKnowledgeVersion(current.itemId, current.version, reasonCode),
                            'Đã từ chối phiên bản.',
                          )
                        }
                        className={`${BUTTON} bg-rose-100 text-rose-900`}
                      >
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        <span>Từ chối</span>
                      </button>
                    </>
                  )}

                  {current.status === 'APPROVED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runVersionAction(
                          () =>
                            archiveKnowledgeVersion(current.itemId, current.version, reasonCode),
                          'Đã lưu trữ phiên bản.',
                        )
                      }
                      className={`${BUTTON} bg-amber-100 text-amber-950`}
                    >
                      <Archive className="w-4 h-4" aria-hidden="true" />
                      <span>Lưu trữ</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
