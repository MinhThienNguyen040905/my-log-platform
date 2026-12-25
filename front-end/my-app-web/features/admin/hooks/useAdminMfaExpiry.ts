import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getProfile, useAccount } from '@/features/user';
import { ApiError } from '@/lib/api/client';

/**
 * Notices that the second factor ran out while /admin is open: at the known time, when the tab comes back after
 * the computer slept, or when an admin request answers 403. The account profile is left alone meanwhile, so the
 * open page keeps its permissions and unsaved text until the code is entered.
 */
export function useAdminMfaExpiry() {
  const { accountProfile, reloadProfile } = useAccount();
  const client = useQueryClient();
  const [expired, setExpired] = useState(false);
  const verified = accountProfile.adminMfa === 'VERIFIED';
  const until = accountProfile.adminMfaVerifiedUntil;

  useEffect(() => {
    if (!verified) return;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const { adminMfa } = await getProfile();
        if (adminMfa === 'CODE_REQUIRED') setExpired(true);
        else if (adminMfa !== 'VERIFIED') await reloadProfile();
      } catch { /* The next request or focus checks again. */ } finally { checking = false; }
    };
    const due = until ? Date.parse(until) : Infinity;
    const timer = until ? window.setTimeout(() => void check(), Math.max(0, due - Date.now()) + 1000) : undefined;
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() >= due) void check(); };
    document.addEventListener('visibilitychange', onVisible);
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error' || event.query.queryKey[0] !== 'admin') return;
      if (event.action.error instanceof ApiError && event.action.error.status === 403) void check();
    });
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); unsubscribe(); };
  }, [verified, until, client, reloadProfile]);

  const reopen = useCallback(async () => {
    await reloadProfile();
    setExpired(false);
    await client.invalidateQueries({ queryKey: ['admin'] });
  }, [client, reloadProfile]);

  return { expired, reopen };
}
