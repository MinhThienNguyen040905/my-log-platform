'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createKnowledgeItem, type KnowledgeVersion } from '../api/admin-knowledge';
import { BUTTON, CARD, ERROR, FIELD, INPUT, knowledgeKey } from '../utils/admin-knowledge';
import { TopicOptions } from './TopicOptions';

/** Writes version 1 of a new article as a draft (UC-27). */
export function KnowledgeCreateForm({ userId, onCreated }: { userId: string; onCreated: (created: KnowledgeVersion) => void }) {
  const client = useQueryClient();
  const [slug, setSlug] = useState('');
  const [topicCode, setTopicCode] = useState('SELF_CARE');
  const [locale, setLocale] = useState('vi');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [ownerTeam, setOwnerTeam] = useState('wellness-editorial');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createKnowledgeItem({
        slug: slug.trim().toLowerCase(), topicCode, locale, sourceName: sourceName.trim(),
        sourceUrl: sourceUrl.trim() || null, ownerTeam: ownerTeam.trim(), title: title.trim(), content: content.trim(),
      });
      void client.invalidateQueries({ queryKey: knowledgeKey(userId) });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bài. Kiểm tra slug và các trường bắt buộc.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} aria-label="Tạo mục kiến thức mới" className={CARD}>
      <h2 className="font-space text-lg font-semibold">Viết bài mới</h2>
      {error && <p role="alert" className={ERROR}>{error}</p>}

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
            <TopicOptions />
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
          rows={14}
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
  );
}
