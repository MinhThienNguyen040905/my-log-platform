'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import styles from '../styles/admin.module.css';

/** The only time these codes are visible: the backend keeps hashes. */
export function AdminRecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void | Promise<unknown> }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const finish = useMutation({ mutationFn: async () => { await onDone(); } });

  const copy = async () => {
    try { await navigator.clipboard.writeText(codes.join('\n')); setCopied('Đã chép.'); }
    catch { setCopied('Không chép được. Hãy bôi đen và chép bằng tay.'); }
  };

  return (
    <div className="grid gap-4">
      <h2 className="font-space text-lg font-semibold">Lưu 10 mã khôi phục</h2>
      <p>Khi mất điện thoại, mỗi mã dùng được một lần thay cho mã 6 số. Các mã này <strong>chỉ hiện lần này</strong>. Hãy cất ở nơi khác điện thoại.</p>
      <ul className={styles.recovery} aria-label="Mã khôi phục">{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={styles.button} onClick={() => void copy()}>
          <Copy className="w-4 h-4" aria-hidden="true" /> Chép tất cả
        </button>
        <span role="status" className={styles.note}>{copied}</span>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
        Tôi đã lưu các mã này. Mất cả điện thoại lẫn mã thì phải nhờ người có quyền vào database.
      </label>
      {finish.isError && <p role="alert" className={styles.error}>Không thể tải lại tài khoản. Vui lòng thử lại.</p>}
      <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!saved || finish.isPending} onClick={() => finish.mutate()}>
        Xong
      </button>
    </div>
  );
}
