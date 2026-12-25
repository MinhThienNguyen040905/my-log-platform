'use client';

import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import type { Achievements } from '../api/achievements';
import { AchievementItem } from './AchievementItem';
import { MotivationCard } from './MotivationCard';

interface AchievementsBoxProps {
  data: Achievements | undefined;
  failed: boolean;
  onRetry: () => void;
}

/** Achievements compartment (UC-33). Shows only what was earned and never hints at what is missing. */
export function AchievementsBox({ data, failed, onRetry }: AchievementsBoxProps) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();

  const news = data?.newlyEarned ?? [];
  const announcement = news.length === 0 ? null
    : news.length === 1 ? t('keepsakes.achievements.newOne', { name: t(`keepsakes.achievements.items.${news[0]}.name`) })
    : news.length === data?.earned.length ? t('keepsakes.achievements.firstVisit')
    : t('keepsakes.achievements.newMany', { count: news.length });

  const summary = data?.summary;
  const facts = !summary ? [] : [
    summary.firstEntryOn && t('keepsakes.achievements.facts.firstEntry', { date: formatDate(summary.firstEntryOn, locale) }),
    summary.writingDays > 0 && t('keepsakes.achievements.facts.days', { count: summary.writingDays }),
    summary.habitCompletions > 0 && t('keepsakes.achievements.facts.habits', { count: summary.habitCompletions }),
    summary.wins > 0 && t('keepsakes.achievements.facts.wins', { count: summary.wins }),
  ].filter((fact): fact is string => !!fact);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="keepsake-achievements" className="flex flex-col gap-4">
        <div>
          <h2 id="keepsake-achievements" className="font-space text-xl font-extrabold sm:text-2xl">{t('keepsakes.achievements.title')}</h2>
          {/* Always rendered, so screen readers announce the text when it arrives. */}
          <div role="status">
            {announcement && <p className="mt-4 rounded-2xl border-2 border-black bg-primary-container p-4 text-sm font-bold">{announcement}</p>}
          </div>
        </div>
        {failed && <p role="alert" className="text-sm text-red-700">{t('keepsakes.achievements.errors.load')}{' '}
          <button type="button" className="underline cursor-pointer" onClick={onRetry}>{t('common.retry')}</button></p>}
        {!data && !failed && <p>{t('common.loading')}</p>}
        {data?.earned.length === 0 && <p>{t('keepsakes.achievements.empty')}</p>}
        {!!data?.earned.length && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.earned.map((item) => <AchievementItem key={item.code} achievement={item} />)}
          </ul>
        )}
      </section>

      <section aria-labelledby="keepsake-lookback" className="flex flex-col gap-5 rounded-2xl border-2 border-black bg-paper-warm p-5 sm:p-8">
        <h2 id="keepsake-lookback" className="font-space text-xl font-extrabold sm:text-2xl">{t('keepsakes.achievements.lookBack')}</h2>
        <MotivationCard />
        {facts.length > 0 && <ul className="flex flex-col gap-1.5">{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>}
      </section>
    </div>
  );
}
