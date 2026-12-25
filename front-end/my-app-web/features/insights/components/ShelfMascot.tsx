'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BatteryCharging, Bean, Droplets, Fish, type LucideIcon } from 'lucide-react';
import { useAccount } from '@/features/user';
import { getMascotMood } from '../api/insights';
import { toMascotChoice, toMascotExpression, toMascotMood, type MascotId } from '../utils/mascots';
import { MASCOT_COMPONENTS } from './mascots';

/** What each mascot is given when the user checks in: water, food, coffee beans, a charge. */
export const MASCOT_CARE_ICON: Record<MascotId, LucideIcon> = { sprout: Droplets, cat: Fish, coffee: Bean, console: BatteryCharging };

/**
 * The chosen mascot beside the bookshelf, wearing the mood the user picked most in the last 7 days and saying so in a
 * speech bubble. Renders nothing when the mascot is hidden in Settings.
 */
export function ShelfMascot() {
  const { t } = useTranslation();
  const { userId, userProfile } = useAccount();
  const choice = toMascotChoice(userProfile.mascot);
  const query = useQuery({ queryKey: ['insights', userId, 'mascot'], queryFn: getMascotMood, enabled: choice !== 'off' });
  if (choice === 'off') return null;

  const data = query.data;
  const mood = toMascotMood(data?.mood);
  const shown = query.isSuccess ? mood : 'idle';
  const calm = data?.calm === true;
  const name = t(`mascot.names.${choice}`);
  const Mascot = MASCOT_COMPONENTS[choice];

  return <section aria-labelledby="mascot-card-title" data-testid="mascot-card" className="flex items-end justify-end gap-2">
    <h3 id="mascot-card-title" className="sr-only">{t('mascot.cardTitle', { name })}</h3>
    <div className="mb-14 flex min-w-0 max-w-72 flex-1 flex-col gap-1 rounded-[14px] rounded-br-[2px] border-2 border-black bg-white px-3 py-2.5 text-[13px] leading-snug text-black">
      {query.isPending && <p>{t('common.loading')}</p>}
      {query.isError && <p role="alert">{t('mascot.loadError')}{' '}
        <button type="button" className="cursor-pointer underline" onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
      {data && <>
        <p className="font-bold">{data.mood ? t('mascot.summary', { mood: t(`mascot.moods.${mood}`), count: data.moodCount, total: data.entryCount }) : t('mascot.noMood')}</p>
        <p>{calm ? t('mascot.messages.calm', { name }) : t(`mascot.messages.${mood}`, { name })}</p>
        {(calm || mood === 'very-bad') && <Link href="/journal-editor" className="font-bold underline">{t('mascot.calmingLink')}</Link>}
      </>}
    </div>
    <div className="-mb-1.5 w-28 shrink-0 sm:w-36">
      <Mascot mood={toMascotExpression(shown, calm)} interactive={!calm} size="100%"
        label={t('mascot.ariaLabel', { name, mood: t(`mascot.moods.${shown}`) })} />
    </div>
  </section>;
}
