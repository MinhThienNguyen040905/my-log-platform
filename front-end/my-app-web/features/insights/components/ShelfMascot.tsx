'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAccount } from '@/features/user';
import { getMascotMood } from '../api/insights';
import { toMascotChoice, toMascotExpression, toMascotMood } from '../utils/mascots';
import { MASCOT_COMPONENTS } from './mascots';

/** The chosen mascot without its message, for sitting on the weekly bookshelf. Nothing when hidden in Settings. */
export function ShelfMascot() {
  const { t } = useTranslation();
  const { userId, userProfile } = useAccount();
  const choice = toMascotChoice(userProfile.mascot);
  const { data } = useQuery({ queryKey: ['insights', userId, 'mascot'], queryFn: getMascotMood, enabled: choice !== 'off' });
  if (choice === 'off') return null;
  const mood = data ? toMascotMood(data.mood) : 'idle';
  const calm = data?.calm === true;
  const Mascot = MASCOT_COMPONENTS[choice];
  return <Mascot mood={toMascotExpression(mood, calm)} interactive={false} size="100%"
    label={t('mascot.ariaLabel', { name: t(`mascot.names.${choice}`), mood: t(`mascot.moods.${mood}`) })} />;
}
