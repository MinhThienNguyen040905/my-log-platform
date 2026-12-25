'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PolaroidCard } from '@/components/ui/ScrapbookDecorations';
import { getRecentEntries } from '@/features/journal';
import { formatDate } from '@/lib/date/format-date';
import { useAppLanguage } from '@/providers/AppLanguageProvider';
import { moodColor } from '../utils/spectrum';

/** The latest entries as polaroids. Nothing is shown until there is one. */
export function RecentMemories({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { locale } = useAppLanguage();
  const query = useQuery({ queryKey: ['journal', userId, 'recent', 4], queryFn: () => getRecentEntries(4) });
  const entries = query.data ?? [];
  if (!query.isError && entries.length === 0) return null;
  return <section aria-labelledby="memories-title">
    <h2 id="memories-title" className="mb-4 font-hand text-3xl leading-tight">{t('dashboard.memories')}</h2>
    {query.isError && <p role="alert" className="text-sm text-red-700">{t('dashboard.metricsError')} <button type="button" className="underline" onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
    <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
      {entries.map((entry, index) => <Link key={entry.id} href="/history-calendar" className="min-w-0">
        <PolaroidCard imageUrl={entry.photoUrl} caption={entry.title} accent={moodColor(entry.emotion?.replace('_', '-')) ?? undefined}
          date={formatDate(entry.date, locale)} rotate={index % 2 === 0 ? -2 : 2} />
      </Link>)}
    </div>
  </section>;
}
