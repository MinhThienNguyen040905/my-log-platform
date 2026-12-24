'use client';

import { useEffect, useState } from 'react';

/** Poll only while this report is pending; let the user resume after a bounded wait. */
export function useReportPolling(waiting: boolean) {
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setTimedOut(true), 120_000);
    return () => window.clearTimeout(timer);
  }, [waiting, attempt]);
  return { timedOut, restart: () => { setTimedOut(false); setAttempt((value) => value + 1); } };
}
