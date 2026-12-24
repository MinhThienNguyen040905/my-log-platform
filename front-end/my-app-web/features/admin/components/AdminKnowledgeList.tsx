'use client';

import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { KNOWLEDGE_STATUSES, knowledgeKey, knowledgeStatusLabel, knowledgeTopicLabel, listKnowledgeItems, TopicOptions } from '@/features/knowledge';
import { useAdminAccess } from '../hooks/useAdminAccess';
import styles from '../styles/admin.module.css';
import { AdminError } from './AdminPage';

const TONES: Record<string, string> = { IN_REVIEW: styles.wait, APPROVED: styles.good, REJECTED: styles.bad };

interface AdminKnowledgeListProps {
  userId: string;
  canWrite: boolean;
  filter: { status: string; topicCode: string };
  onFilter: (filter: { status: string; topicCode: string }) => void;
  articleHref: (itemId: string, version: number) => string;
  newHref: string;
}

/** Every article, one row each; the backend filters (UC-27). */
export function AdminKnowledgeList({ userId, canWrite, filter, onFilter, articleHref, newHref }: AdminKnowledgeListProps) {
  const { has } = useAdminAccess();
  const query = useInfiniteQuery({
    queryKey: [...knowledgeKey(userId), 'list', filter.status, filter.topicCode],
    queryFn: ({ pageParam }) => listKnowledgeItems(filter, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: canWrite || has('knowledge:review'),
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      {(query.isLoadingError || query.isRefetchError) && <AdminError error={query.error} />}
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <div className={`${styles.fields} min-w-0`}>
            <label className={styles.field}>
              Trạng thái
              <select value={filter.status} onChange={(event) => onFilter({ ...filter, status: event.target.value })}>
                <option value="">Tất cả</option>
                {KNOWLEDGE_STATUSES.map((code) => <option key={code} value={code}>{knowledgeStatusLabel(code)}</option>)}
              </select>
            </label>
            <label className={`${styles.field} min-w-0`}>
              Chủ đề
              <select value={filter.topicCode} onChange={(event) => onFilter({ ...filter, topicCode: event.target.value })}>
                <option value="">Tất cả</option>
                <TopicOptions />
              </select>
            </label>
          </div>
          {canWrite && <Link href={newHref} className={`${styles.button} ${styles.primary}`}>Soạn bài mới</Link>}
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Bài viết</th>
              <th>Chủ đề</th>
              <th>Phiên bản</th>
              <th>Trạng thái</th>
              <th>Cập nhật</th>
              <th className={styles.end}><span className="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className={styles.empty}>
                  {query.isPending ? 'Đang tải danh sách bài...' : query.isError ? 'Chưa tải được danh sách bài.'
                    : filter.status || filter.topicCode ? 'Không có bài nào phù hợp.' : 'Kho chưa có bài nào.'}
                </td>
              </tr>
            ) : items.map((item) => (
              <tr key={item.itemId}>
                <td data-label="Bài viết">
                  <span className="grid min-w-0">
                    <b>{item.title}</b>
                    <span className={`${styles.note} break-all`}>{item.slug}</span>
                  </span>
                </td>
                <td data-label="Chủ đề"><span title={item.topicCode}>{knowledgeTopicLabel(item.topicCode)}</span></td>
                <td data-label="Phiên bản">
                  <span className="grid whitespace-nowrap">
                    v{item.version}
                    {item.latestVersion !== item.version && <span className={styles.note}>Mới nhất: v{item.latestVersion}</span>}
                    {item.approvedVersion !== null && item.approvedVersion !== item.version && (
                      <span className={styles.note}>Đã duyệt: v{item.approvedVersion}</span>
                    )}
                  </span>
                </td>
                <td data-label="Trạng thái"><span className={`${styles.tag} ${TONES[item.status] ?? ''}`}>{knowledgeStatusLabel(item.status)}</span></td>
                <td data-label="Cập nhật">{new Date(item.updatedAt).toLocaleDateString('vi-VN')}</td>
                <td className={styles.end}>
                  <Link href={articleHref(item.itemId, item.version)} className={styles.button} aria-label={`Mở bài ${item.title}`}>Mở bài</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length > 0 && (
          <div className={styles.footer}>
            <p>{query.hasNextPage ? `Đã tải ${items.length} bài.` : `Đã tải hết ${items.length} bài.`}</p>
            {query.isFetchNextPageError && <p role="alert" className="text-red-800">Không tải thêm được. Vui lòng thử lại.</p>}
            {query.hasNextPage && (
              <button type="button" className={styles.button} onClick={() => void query.fetchNextPage()} disabled={query.isFetching}>
                {query.isFetching ? 'Đang tải...' : 'Tải thêm'}
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
