'use client';

import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppLanguage } from '@/providers/AppLanguageProvider';

const MAX_BODY = 5000;

/** Ruled writing paper; the lines scroll with the text. */
export function LetterPaper({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const id = useId();
  const count = (n: number) => n.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN');
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-space text-sm font-bold">{t('keepsakes.bodyLabel')}</label>
      <textarea id={id} value={value} maxLength={MAX_BODY} rows={6} placeholder={t('keepsakes.bodyPlaceholder')}
        onChange={(event) => onChange(event.target.value)}
        className="w-full resize-y rounded border-0 px-1 font-hand text-xl leading-9 [background:repeating-linear-gradient(transparent_0_35px,var(--color-border-soft)_35px_36px)_local]" />
      <p className="text-sm text-on-surface-variant">{t('keepsakes.count', { used: count(value.length), max: count(MAX_BODY) })}</p>
    </div>
  );
}
