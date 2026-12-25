'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useJournal } from '@/features/journal';
import { getConsents, setConsent } from '@/features/user';
import { getKeepsakePreferences } from '../api/letters';

const CONSENT = 'SMALL_WINS';
/** Version of the wording below; change it when what the user agrees to changes. */
const CONSENT_VERSION = 'sw-v1';

/** Opt-in to showing small progress found in the journal. Hidden when the server cannot do it, unless it is already on. */
export function JournalWinsSwitch() {
  const { t } = useTranslation();
  const { userId } = useJournal();
  const client = useQueryClient();
  const consentsKey = ['wins', userId, 'consents'];
  const consents = useQuery({ queryKey: consentsKey, queryFn: getConsents });
  const preferences = useQuery({ queryKey: ['keepsake-preferences', userId], queryFn: getKeepsakePreferences });
  const save = useMutation({
    mutationFn: (granted: boolean) => setConsent(CONSENT, CONSENT_VERSION, granted),
    // Also reloads the list: switching off removes what was found.
    onSettled: () => client.invalidateQueries({ queryKey: ['wins', userId] }),
  });
  const granted = (type: string) => consents.data?.find((consent) => consent.type === type)?.granted === true;
  const on = granted(CONSENT);
  if (!consents.data || (!on && !preferences.data?.journalWinsAvailable)) return null;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-black bg-paper-warm p-4 sm:p-5">
      <label className="flex min-h-11 items-center gap-3 font-space text-base font-bold">
        <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={save.isPending ? save.variables : on}
          disabled={save.isPending} onChange={(event) => save.mutate(event.target.checked)} />
        {t('keepsakes.wins.journal.switch')}
      </label>
      <p className="text-sm">{t('keepsakes.wins.journal.about')}</p>
      <p className="text-sm">{t(on ? 'keepsakes.wins.journal.on' : 'keepsakes.wins.journal.off')}</p>
      {on && !granted('AI_PROCESSING') && <p className="text-sm font-bold">{t('keepsakes.wins.journal.needsAi')}{' '}
        <Link href="/setting" className="underline">{t('keepsakes.wins.journal.settings')}</Link></p>}
      {save.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.errors.failed')}</p>}
    </div>
  );
}
