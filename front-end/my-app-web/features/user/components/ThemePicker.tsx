'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Palette } from 'lucide-react';
import { applyTheme, THEMES, toTheme, type Theme } from '@/lib/theme';
import { useToast } from '@/providers/ToastProvider';
import { useAccount } from '../context/AccountContext';

const BOOKS = [1, 2, 3, 4, 5];

/** Settings section: pick the app colours. Shown at once, saved to the profile, put back if saving fails. */
export function ThemePicker() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { userProfile, updateProfile } = useAccount();
  const saved = toTheme(userProfile.theme);
  const [pending, setPending] = useState<Theme | null>(null);
  const current = pending ?? saved;

  const choose = async (theme: Theme) => {
    if (theme === saved || pending) return;
    setPending(theme);
    applyTheme(theme);
    try {
      await updateProfile({ theme });
      showToast({ title: t('theme.saved'), type: 'success' });
    } catch (error) {
      applyTheme(saved);
      showToast({ title: t('theme.saveError'), message: error instanceof Error ? error.message : undefined, type: 'error' });
    } finally {
      setPending(null);
    }
  };

  return <div className="flex flex-col gap-2" data-testid="theme-picker">
    <span className="flex items-center gap-1.5 font-space text-xs font-extrabold uppercase text-black">
      <Palette className="h-3.5 w-3.5" aria-hidden="true" />{t('theme.title')}
    </span>
    <p className="text-xs text-gray-600">{t('theme.hint')}</p>
    <div role="radiogroup" aria-label={t('theme.title')} className="grid gap-3 sm:grid-cols-3">
      {THEMES.map((theme) => <button key={theme} type="button" role="radio" aria-checked={current === theme} disabled={pending !== null}
        onClick={() => void choose(theme)}
        className={`cursor-pointer rounded-2xl border-2 border-black bg-white p-2.5 text-left disabled:cursor-wait ${current === theme ? 'shadow-neo' : ''}`}>
        {/* data-theme scopes the colours, so every option previews its own shelf. */}
        <span data-theme={theme} aria-hidden="true" className="block overflow-hidden rounded-lg border-2 border-black bg-(--theme-shelf) px-3 pt-3">
          <span className="flex h-12 items-end gap-1">
            <i className="h-11 flex-1 rounded-t border-2 border-b-0 border-black bg-primary-container" />
            {BOOKS.map((n) => <i key={n} className="flex-1 rounded-t border-2 border-b-0 border-black"
              style={{ background: `var(--theme-book-${n})`, height: `${70 + (n * 17) % 26}%` }} />)}
          </span>
          <span className="-mx-3 block h-2 border-t-2 border-black bg-(--theme-shelf-board)" />
        </span>
        <span className="mt-2 flex items-center justify-between gap-2 font-space text-sm font-bold text-black">
          {t(`theme.names.${theme}`)}{current === theme && <Check className="h-4 w-4 stroke-[3]" aria-hidden="true" />}
        </span>
        <span className="block text-xs text-gray-600">{t(`theme.moods.${theme}`)}</span>
      </button>)}
    </div>
  </div>;
}
