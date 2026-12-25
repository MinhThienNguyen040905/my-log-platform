'use client';

import { Medal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Achievement } from '../api/achievements';

export function AchievementItem({ achievement, compact = false }: { achievement: Achievement; compact?: boolean }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  return (
    <li className={`flex items-start gap-3 rounded-2xl border-2 border-black bg-white ${compact ? 'p-3' : 'p-4'}`}>
      <span className={`flex shrink-0 items-center justify-center rounded-full border-2 border-black bg-primary-container ${compact ? 'h-9 w-9' : 'h-12 w-12'}`}>
        <Medal className={compact ? 'h-4 w-4' : 'h-6 w-6'} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-space text-sm font-extrabold break-words">{t(`keepsakes.achievements.items.${achievement.code}.name`)}</p>
        {!compact && <p className="mt-0.5 text-sm">{t(`keepsakes.achievements.items.${achievement.code}.text`)}</p>}
        <p className="mt-0.5 text-sm text-on-surface-variant">{formatDate(achievement.earnedOn, locale)}</p>
      </div>
    </li>
  );
}
