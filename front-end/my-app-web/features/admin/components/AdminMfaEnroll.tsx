'use client';

import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { confirmAdminMfaSetup, type AdminMfaSecret } from '../api/admin-mfa-api';
import { AdminMfaForm } from './AdminMfaForm';
import { AdminRecoveryCodes } from './AdminRecoveryCodes';

interface AdminMfaEnrollProps {
  secret: AdminMfaSecret;
  /** After the owner confirmed that the recovery codes are saved. */
  onDone: () => void | Promise<unknown>;
  onRestart: () => void;
}

/** Adds the key to an authenticator app, proves it with a first code, then shows the recovery codes. */
export function AdminMfaEnroll({ secret, onDone, onRestart }: AdminMfaEnrollProps) {
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  if (recoveryCodes) return <AdminRecoveryCodes codes={recoveryCodes} onDone={onDone} />;

  return (
    <div className="grid gap-4">
      <p>Mở ứng dụng tạo mã trên điện thoại (Google Authenticator, Microsoft Authenticator, Aegis...) và quét mã này.</p>
      {/* Drawn here in the browser: the key goes to no QR service. */}
      <div className="justify-self-center rounded-2xl bg-white p-3">
        <QRCodeSVG value={secret.otpauthUri} size={184} marginSize={2} title="Mã QR để thêm vào ứng dụng" />
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Không quét được? Nhập khóa bằng tay</summary>
        <code className="mt-2 block select-all break-all text-sm">{secret.secret.replace(/(.{4})(?=.)/g, '$1 ')}</code>
      </details>
      <AdminMfaForm kind="code" label="Mã 6 số trong ứng dụng" submitLabel="Xác nhận" autoFocus
        onSubmit={async (code) => setRecoveryCodes(await confirmAdminMfaSetup(code))} />
      <button type="button" className="justify-self-start text-sm underline cursor-pointer" onClick={onRestart}>Làm lại từ đầu</button>
    </div>
  );
}
