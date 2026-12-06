'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAccount } from '../context/AccountContext';
import { AccountApiError } from '../api/client';

export function ProfileAvatarCard() {
  const { t } = useTranslation();
  const { userProfile, accountProfile, updateAvatar, reloadProfile } = useAccount();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);

  const clearSelection = () => {
    setFile(null); setPreview(null);
    if (input.current) input.current.value = '';
  };
  const choose = (next?: File) => {
    if (!next) return;
    setMessage(null); setError(null);
    if (!['image/jpeg', 'image/png'].includes(next.type) || next.size === 0 || next.size > 5 * 1024 * 1024) {
      setError(t('profileAvatar.invalid')); return;
    }
    setFile(next); setPreview(URL.createObjectURL(next));
  };
  const save = async (remove = false) => {
    if (busy || (!remove && !file)) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await updateAvatar(remove ? null : file);
      clearSelection(); setMessage(t(remove ? 'profileAvatar.removed' : 'profileAvatar.saved'));
    } catch (cause) {
      if (cause instanceof AccountApiError && cause.status === 409) {
        clearSelection();
        try { await reloadProfile(); } catch { /* Keep the conflict message and let the user reload. */ }
        setError(t('profileAvatar.conflict'));
      } else if (cause instanceof AccountApiError && cause.status === 429) setError(t('profileAvatar.quota'));
      else setError(cause instanceof Error ? cause.message : t('profileAvatar.failed'));
    } finally { setBusy(false); }
  };

  return <section className="bg-white border-2 border-black rounded-2xl p-5 sm:p-6 shadow-neo-sm flex flex-col gap-4" aria-labelledby="profile-avatar-title">
    <h2 id="profile-avatar-title" className="font-space text-base font-extrabold">{t('profileAvatar.title')}</h2>
    <div className="flex items-center gap-5">
      <Image src={preview || userProfile.avatarUrl || '/avatar.png'} alt={t('profileAvatar.alt')} width={96} height={96}
        unoptimized className="h-24 w-24 rounded-full border-2 border-black object-cover bg-paper-warm shrink-0" />
      <div className="flex flex-col gap-2">
        <p className="text-sm text-gray-600">{t('profileAvatar.hint')}</p>
        <input ref={input} type="file" accept="image/jpeg,image/png" disabled={busy} aria-label={t('profileAvatar.choose')}
          className="sr-only" onChange={(event) => choose(event.currentTarget.files?.[0])} />
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          className="inline-flex items-center gap-2 self-start rounded-xl border-2 border-black px-3 py-2 font-bold text-sm bg-paper-warm disabled:opacity-50">
          <Camera className="h-4 w-4" aria-hidden="true" />{t('profileAvatar.choose')}
        </button>
      </div>
    </div>
    {file && <div className="flex flex-wrap gap-3">
      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl border-2 border-black bg-brand-lime px-4 py-2 font-bold disabled:opacity-50">
        {t(busy ? 'profileAvatar.saving' : 'profileAvatar.save')}
      </button>
      <button type="button" disabled={busy} onClick={clearSelection} className="px-3 py-2 font-bold underline disabled:opacity-50">{t('profileAvatar.cancel')}</button>
    </div>}
    {!file && accountProfile.avatarUrl && <button type="button" disabled={busy} onClick={() => void save(true)}
      className="inline-flex items-center gap-2 self-start text-sm font-bold underline disabled:opacity-50">
      <Trash2 className="h-4 w-4" aria-hidden="true" />{t(busy ? 'profileAvatar.saving' : 'profileAvatar.remove')}
    </button>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="text-sm text-green-800">{message}</p>}
  </section>;
}
