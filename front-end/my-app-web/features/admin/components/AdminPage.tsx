'use client';

import { RefreshCw } from 'lucide-react';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { ADMIN_SECTIONS, type AdminSectionId } from '../utils/sections';
import styles from '../styles/admin.module.css';

interface AdminPageProps {
  section: AdminSectionId;
  onRefresh?: () => void;
  refreshing?: boolean;
  children: React.ReactNode;
}

/** Heading of one /admin page; without the section's permission it shows only that (typed URL). */
export function AdminPage({ section, onRefresh, refreshing = false, children }: AdminPageProps) {
  const { sections } = useAdminAccess();
  const { label, description, href } = ADMIN_SECTIONS[section];
  if (!sections.some((item) => item.href === href)) {
    return <p role="alert" className={styles.error}>Bạn không có quyền xem mục {label}.</p>;
  }
  return (
    <>
      <header className={styles.head}>
        <div>
          <h1 className="font-hand">{label}</h1>
          <p>{description}</p>
        </div>
        {onRefresh && (
          <button type="button" className={styles.button} onClick={onRefresh} disabled={refreshing}>
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Làm mới
          </button>
        )}
      </header>
      {children}
    </>
  );
}

/** A failed section: only that part shows the error, the rest of the page stays usable. */
export function AdminError({ error }: { error: unknown }) {
  return (
    <p role="alert" className={styles.error}>
      {error instanceof Error ? error.message : 'Không thể tải dữ liệu quản trị.'}
    </p>
  );
}
