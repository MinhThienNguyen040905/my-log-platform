'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useAdminMfaExpiry } from '../hooks/useAdminMfaExpiry';
import { AdminMfaCode } from './AdminMfaCode';
import { AdminMfaSetup } from './AdminMfaSetup';
import styles from '../styles/admin.module.css';

/** Menu and look shared by every /admin page. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { sections, mfa } = useAdminAccess();
  const { expired, reopen } = useAdminMfaExpiry();
  const nav = useRef<HTMLElement>(null);

  // On small screens the menu scrolls sideways: bring the open page's item into view.
  useEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (nav.current && active) nav.current.scrollLeft = active.offsetLeft - (nav.current.clientWidth - active.clientWidth) / 2;
  }, [pathname]);

  if (mfa === 'SETUP_REQUIRED') return <AdminMfaSetup />;
  if (mfa === 'CODE_REQUIRED') return <AdminMfaCode expired={false} onVerified={reopen} />;
  if (sections.length === 0) return (
    <div className="max-w-xl mx-auto p-8" role="alert">
      <h1 className="text-2xl font-bold">Không có quyền truy cập quản trị</h1>
      <p className="mt-3">Tài khoản này không được phép xem dữ liệu quản trị.</p>
      <Link href="/dashboard" className="underline mt-4 inline-block">Về bảng điều khiển</Link>
    </div>
  );

  return <>
    {expired && <AdminMfaCode expired onVerified={reopen} />}
    <div data-theme="paper" className={styles.shell} hidden={expired}>
      <nav ref={nav} className={styles.nav} aria-label="Mục quản trị">
        {sections.map((section) => (
          <Link key={section.href} href={section.href} aria-current={pathname === section.href ? 'page' : undefined}>
            <section.icon className="w-4 h-4" aria-hidden="true" />
            {section.label}
          </Link>
        ))}
      </nav>
      <div className={styles.content}>{children}</div>
    </div>
  </>;
}
