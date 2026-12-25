'use client';

import { useState } from 'react';
import { useAccount } from '@/features/user';
import { startAdminMfaSetup, type AdminMfaSecret } from '../api/admin-mfa-api';
import { AdminMfaEnroll } from './AdminMfaEnroll';
import { AdminMfaGoogleStart } from './AdminMfaGoogleStart';
import { AdminMfaForm } from './AdminMfaForm';
import { AdminMfaScreen } from './AdminMfaScreen';

/** First setup: confirm who asks, add the key to the phone, save the recovery codes. */
export function AdminMfaSetup() {
  const { userProfile, reloadProfile } = useAccount();
  const [secret, setSecret] = useState<AdminMfaSecret | null>(null);

  return (
    <AdminMfaScreen title="Thiết lập xác minh hai lớp">
      {secret ? <AdminMfaEnroll secret={secret} onDone={reloadProfile} onRestart={() => setSecret(null)} /> : (
        <>
          <p>Trang quản trị cần thêm một mã từ điện thoại, để người khác biết mật khẩu của bạn cũng không vào được. Phần nhật ký không bị ảnh hưởng.</p>
          {userProfile.canChangePassword === false
            ? <AdminMfaGoogleStart onStart={async () => setSecret(await startAdminMfaSetup({}))} />
            : <AdminMfaForm kind="password" label="Nhập lại mật khẩu của bạn" submitLabel="Tiếp tục" autoFocus
                onSubmit={async (password) => setSecret(await startAdminMfaSetup({ password }))} />}
        </>
      )}
    </AdminMfaScreen>
  );
}
