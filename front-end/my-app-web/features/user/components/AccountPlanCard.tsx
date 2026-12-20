'use client';

import { Crown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** The user's own plan (UC-30). Display only: the plan does not unlock anything yet, so no benefits are listed. */
export function AccountPlanCard({ plan, expiresAt }: { plan?: 'FREE' | 'PRO'; expiresAt?: string | null }) {
  const { t, i18n } = useTranslation();
  const isPro = plan === 'PRO';
  const detail = !isPro
    ? t('settingsExtra.planFreeNote')
    : expiresAt
      ? t('settingsExtra.planUntil', { date: new Date(expiresAt).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'vi-VN') })
      : t('settingsExtra.planNoEnd');

  return (
    <section className="bg-white border-2 border-black rounded-2xl p-5 sm:p-6 shadow-neo-sm flex flex-wrap items-center justify-between gap-3" data-testid="account-plan">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl border-2 border-black flex items-center justify-center shadow-neo-xs ${isPro ? 'bg-primary-container' : 'bg-paper-warm'}`}>
          <Crown className="w-5 h-5 text-black" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-space text-base font-extrabold text-black">{t('settingsExtra.planTitle')}</h2>
          <p className="font-sans text-sm text-gray-600">{detail}</p>
        </div>
      </div>
      <span className={`px-3 py-1 rounded-xl border-2 border-black font-space text-sm font-extrabold shadow-neo-xs ${isPro ? 'bg-primary-container text-black' : 'bg-white text-gray-700'}`}>
        {isPro ? t('settingsExtra.planPro') : t('settingsExtra.planFree')}
      </span>
    </section>
  );
}
