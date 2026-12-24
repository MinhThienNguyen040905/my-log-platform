import styles from '../styles/admin.module.css';

interface AdminLoadMoreProps {
  loaded: number;
  hasMore: boolean;
  loading: boolean;
  /** The next page failed; rows already loaded stay visible. */
  failed: boolean;
  onLoadMore: () => void;
}

/** Footer of a cursor-paged admin table. Search and filters are client-side, so it says what they cover. */
export function AdminLoadMore({ loaded, hasMore, loading, failed, onLoadMore }: AdminLoadMoreProps) {
  if (loaded === 0) return null;
  return (
    <div className={styles.footer}>
      <p>{hasMore ? `Đã tải ${loaded} dòng. Tìm kiếm và bộ lọc chỉ áp dụng cho phần đã tải.` : `Đã tải hết ${loaded} dòng.`}</p>
      {failed && <p role="alert" className="text-red-800">Không tải thêm được. Vui lòng thử lại.</p>}
      {hasMore && (
        <button type="button" className={styles.button} onClick={onLoadMore} disabled={loading}>
          {loading ? 'Đang tải...' : 'Tải thêm'}
        </button>
      )}
    </div>
  );
}
