'use client';

import { useState } from 'react';
import { useToast } from '@/providers/ToastProvider';
import { verifyAdminMfa, type AdminMfaVerification } from '../api/admin-mfa-api';
import { AdminMfaForm } from './AdminMfaForm';
import { AdminMfaScreen } from './AdminMfaScreen';

interface AdminMfaCodeProps {
  /** The 12 hours ran out while a page was open; it is kept behind this screen. */
  expired: boolean;
  onVerified: () => Promise<unknown>;
}

export function AdminMfaCode({ expired, onVerified }: AdminMfaCodeProps) {
  const [recovery, setRecovery] = useState(false);
  const { showToast } = useToast();

  const finish = async (result: AdminMfaVerification) => {
    if (recovery) showToast({
      title: `Còn ${result.recoveryCodesLeft} mã khôi phục`,
      message: 'Hãy vào mục Bảo mật để đổi điện thoại hoặc tạo bộ mã mới.',
      type: 'info',
    });
    await onVerified();
  };

  return (
    <AdminMfaScreen title="Nhập mã xác minh">
      <p>{expired ? 'Đã quá 12 giờ từ lần nhập mã trước. Trang bạn đang mở vẫn được giữ nguyên.' : 'Trang quản trị cần mã từ điện thoại của bạn. Mã dùng được trong 12 giờ cho lần đăng nhập này.'}</p>
      {recovery
        ? <AdminMfaForm key="recovery" kind="recovery" label="Mã khôi phục" submitLabel="Vào trang quản trị" autoFocus
            onSubmit={async (recoveryCode) => finish(await verifyAdminMfa({ recoveryCode }))} />
        : <AdminMfaForm key="code" kind="code" label="Mã 6 số trong ứng dụng" submitLabel="Vào trang quản trị" autoFocus
            onSubmit={async (code) => finish(await verifyAdminMfa({ code }))} />}
      <button type="button" className="justify-self-start text-sm underline cursor-pointer" onClick={() => setRecovery(!recovery)}>
        {recovery ? 'Dùng mã 6 số trong ứng dụng' : 'Mất điện thoại? Dùng mã khôi phục'}
      </button>
    </AdminMfaScreen>
  );
}
