'use client';

import { useState } from 'react';
import { useAccount } from '@/features/user';
import { regenerateAdminRecoveryCodes, startAdminMfaSetup, type AdminMfaSecret } from '../api/admin-mfa-api';
import { AdminMfaEnroll } from './AdminMfaEnroll';
import { AdminMfaForm } from './AdminMfaForm';
import { AdminPage } from './AdminPage';
import { AdminRecoveryCodes } from './AdminRecoveryCodes';
import styles from '../styles/admin.module.css';

/** Change of phone and new recovery codes; both need a fresh code from the current phone (UC-32 §3.3). */
export function AdminSecurityView() {
  const { accountProfile, reloadProfile } = useAccount();
  const [secret, setSecret] = useState<AdminMfaSecret | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const until = accountProfile.adminMfaVerifiedUntil;

  return (
    <AdminPage section="security">
      {until && <p className={styles.note}>Lần đăng nhập này sẽ được hỏi mã lại lúc {new Date(until).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}.</p>}
      <div className="grid gap-5 lg:grid-cols-2 items-start">
        <section className={styles.panel}>
          <div className={styles.panelHead}><h2>Đổi điện thoại</h2></div>
          <div className={`${styles.pad} grid gap-4`}>
            {secret ? <AdminMfaEnroll secret={secret} onRestart={() => setSecret(null)}
              onDone={async () => { await reloadProfile(); setSecret(null); }} /> : <>
              <p>Điện thoại cũ vẫn dùng được cho đến khi điện thoại mới nhập đúng mã. Sau đó các lần đăng nhập khác phải nhập mã lại.</p>
              <AdminMfaForm kind="code" label="Mã 6 số từ điện thoại hiện tại" submitLabel="Đổi điện thoại"
                onSubmit={async (code) => setSecret(await startAdminMfaSetup({ code }))} />
            </>}
          </div>
        </section>
        <section className={styles.panel}>
          <div className={styles.panelHead}><h2>Mã khôi phục</h2></div>
          <div className={`${styles.pad} grid gap-4`}>
            {codes ? <AdminRecoveryCodes codes={codes} onDone={() => setCodes(null)} /> : <>
              <p>Tạo 10 mã mới khi bạn đã dùng gần hết hoặc nghi bộ cũ bị lộ. Bộ cũ mất hiệu lực ngay.</p>
              <AdminMfaForm kind="code" label="Mã 6 số trong ứng dụng" submitLabel="Tạo bộ mã mới"
                onSubmit={async (code) => setCodes(await regenerateAdminRecoveryCodes(code))} />
            </>}
          </div>
        </section>
      </div>
    </AdminPage>
  );
}
