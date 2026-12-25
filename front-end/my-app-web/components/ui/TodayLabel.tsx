'use client';

import { useEffect, useState } from 'react';
import { useAppLanguage } from '@/providers/AppLanguageProvider';

/** Today's date in the profile's timezone. Filled in after mounting: the server does not know the reader's day. */
export function TodayLabel({ timezone }: { timezone: string }) {
  const { locale } = useAppLanguage();
  const [label, setLabel] = useState('');
  useEffect(() => {
    const update = () => setLabel(new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: timezone,
    }).format(new Date()));
    const first = window.setTimeout(update, 0);
    const timer = window.setInterval(update, 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, [timezone, locale]);
  return <p className="min-h-6 text-sm font-bold text-on-surface-variant">{label}</p>;
}
