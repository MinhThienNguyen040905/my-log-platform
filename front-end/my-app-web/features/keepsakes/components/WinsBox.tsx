'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWins } from '../hooks/useWins';
import { PLAIN_BUTTON } from './Confirm';
import { JournalWinsSwitch } from './JournalWinsSwitch';
import { WinForm } from './WinForm';
import { WinItem } from './WinItem';

/** Small wins compartment (UC-19): notes the user writes, and sentences found in the journal when they switched that on. No totals, streaks or scores. */
export function WinsBox({ today }: { today: string }) {
  const { t } = useTranslation();
  const { wins, create, update, remove } = useWins();
  const [saved, setSaved] = useState(false);
  const items = wins.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="keepsake-win-new" className="flex flex-col gap-4 rounded-2xl border-2 border-black bg-white p-5 shadow-neo sm:p-8">
        <h2 id="keepsake-win-new" className="font-space text-xl font-extrabold sm:text-2xl">{t('keepsakes.wins.write')}</h2>
        <p className="text-sm text-on-surface-variant">{t('keepsakes.wins.hint')}</p>
        <WinForm today={today} onSave={async (input) => { setSaved(false); await create.mutateAsync(input); setSaved(true); }} />
        <p role="status" className="text-sm font-bold text-primary empty:hidden">{saved ? t('keepsakes.wins.saved') : null}</p>
      </section>

      <section aria-labelledby="keepsake-wins" className="flex flex-col gap-4">
        <h2 id="keepsake-wins" className="font-space text-xl font-extrabold sm:text-2xl">{t('keepsakes.wins.list')}</h2>
        <JournalWinsSwitch />
        {wins.isPending && <p>{t('common.loading')}</p>}
        {wins.isError && <p role="alert" className="text-sm text-red-700">{t('keepsakes.wins.errors.load')}{' '}
          <button type="button" className="underline cursor-pointer" onClick={() => void wins.refetch()}>{t('common.retry')}</button></p>}
        {wins.isSuccess && items.length === 0 && <p>{t('keepsakes.wins.empty')}</p>}
        {items.length > 0 && (
          <ul className="flex flex-col gap-4">
            {items.map((win) => (
              <WinItem key={win.id} win={win} today={today}
                onUpdate={async (input) => { await update.mutateAsync({ win, input }); }} onDelete={() => remove.mutateAsync(win.id)} />
            ))}
          </ul>
        )}
        {wins.hasNextPage && <button type="button" className={`${PLAIN_BUTTON} self-start`} disabled={wins.isFetchingNextPage} onClick={() => void wins.fetchNextPage()}>{t('keepsakes.wins.more')}</button>}
      </section>
    </div>
  );
}
