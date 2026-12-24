'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getKnowledgeVersion, listKnowledgeVersions, type KnowledgeVersion } from '../api/admin-knowledge';
import { CARD, ERROR, knowledgeKey, knowledgeStatusLabel, knowledgeTopicLabel, REASON_LABELS } from '../utils/admin-knowledge';
import { KnowledgeVersionEditor } from './KnowledgeVersionEditor';

interface KnowledgeArticleProps {
  itemId: string;
  version: number;
  userId: string;
  /** Holds `knowledge:write`: edit, submit, start a new version. */
  canWrite: boolean;
  /** Holds `knowledge:review`: approve, reject, archive. */
  canReview: boolean;
  onOpenVersion: (version: number) => void;
}

/** One version of an article with its source, its history and the actions its status allows (UC-27). */
export function KnowledgeArticle({ itemId, version, userId, canWrite, canReview, onOpenVersion }: KnowledgeArticleProps) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const key = [...knowledgeKey(userId), itemId];
  const article = useQuery({ queryKey: [...key, version], queryFn: () => getKnowledgeVersion(itemId, version) });
  const history = useQuery({ queryKey: [...key, 'versions'], queryFn: () => listKnowledgeVersions(itemId) });

  const run = async (action: () => Promise<KnowledgeVersion>, message: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await action();
      client.setQueryData([...key, updated.version], updated);
      setNotice(message);
      if (updated.version !== version) onOpenVersion(updated.version);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thao tác không thành công.');
    } finally {
      setBusy(false);
      // Also after a failure: a conflict means this page was out of date.
      void client.invalidateQueries({ queryKey: knowledgeKey(userId) });
    }
  };

  if (article.isPending) return <p className={CARD}>Đang tải bài viết...</p>;
  if (!article.data) return <p role="alert" className={ERROR}>{article.error instanceof Error ? article.error.message : 'Không tải được bài viết.'}</p>;
  const current = article.data;
  const versions = history.data?.items ?? [];
  const approved = versions.find((item) => item.status === 'APPROVED' && item.version !== version)?.version;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <section aria-label="Nội dung bài viết" className={`${CARD} lg:col-span-8`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-line)] pb-3">
          <h2 className="min-w-0 break-words font-space text-base font-semibold">{current.slug} · v{current.version}</h2>
          <span className="rounded-full bg-paper-warm px-3 py-0.5 text-[13px] font-bold">{knowledgeStatusLabel(current.status)}</span>
        </div>
        {error && <p role="alert" className={ERROR}>{error}</p>}
        {notice && <p role="status" className="rounded-2xl bg-lime-100 px-4 py-3 text-sm text-lime-900">{notice}</p>}
        <KnowledgeVersionEditor
          // A changed text or status starts the form again from what is saved.
          key={`${current.checksum}:${current.title}:${current.status}`}
          current={current}
          approvedVersion={approved}
          busy={busy}
          canWrite={canWrite}
          canReview={canReview}
          run={run}
        />
      </section>

      <div className="contents lg:col-span-4 lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
        {/* On a phone the source comes before the text, so it is read before approving. */}
        <section aria-label="Nguồn và chủ đề" className={`${CARD} order-first lg:order-none`}>
          <h2 className="font-space text-base font-semibold">Nguồn và chủ đề</h2>
          <dl className="grid gap-2 break-words">
            <div><dt className="text-[var(--admin-mute)]">Nguồn</dt><dd className="font-semibold">{current.sourceName}</dd></div>
            <div>
              <dt className="text-[var(--admin-mute)]">Liên kết nguồn</dt>
              <dd>
                {current.sourceUrl?.startsWith('https://')
                  ? <a href={current.sourceUrl} target="_blank" rel="noopener noreferrer" className="break-all underline">{current.sourceUrl}</a>
                  : 'Không có'}
              </dd>
            </div>
            <div><dt className="text-[var(--admin-mute)]">Chủ đề</dt><dd>{knowledgeTopicLabel(current.topicCode)} ({current.locale})</dd></div>
          </dl>
        </section>

        <section aria-label="Các phiên bản" className={CARD}>
          <h2 className="font-space text-base font-semibold">Các phiên bản</h2>
          {history.isPending && <p>Đang tải các phiên bản...</p>}
          {history.isError && <p role="alert" className={ERROR}>Không tải được các phiên bản.</p>}
          <ul className="grid gap-1">
            {versions.map((item) => (
              <li key={item.version}>
                <button
                  type="button"
                  onClick={() => onOpenVersion(item.version)}
                  aria-current={item.version === version ? 'true' : undefined}
                  className="grid min-h-11 w-full cursor-pointer content-center rounded-[14px] px-3.5 py-2 text-start hover:bg-paper-warm aria-[current]:bg-paper-warm"
                >
                  <span className="font-semibold">v{item.version}: {knowledgeStatusLabel(item.status).toLowerCase()}</span>
                  <span className="text-[var(--admin-mute)]">
                    {new Date(item.updatedAt).toLocaleDateString('vi-VN')}
                    {item.reasonCode && `, lý do: ${(REASON_LABELS[item.reasonCode] ?? item.reasonCode).toLowerCase()}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
