'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import type { CalmPlay } from './CalmPlay';

/**
 * Loads the toys only when the tab is opened. A failed download (offline) must stay a message here:
 * with React.lazy it would reach the page's error screen and take the unsaved entry with it.
 */
export function CalmPlayTab(props: ComponentProps<typeof CalmPlay>) {
  const [Play, setPlay] = useState<typeof CalmPlay | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    import('./CalmPlay').then(
      (module) => { if (active) setPlay(() => module.CalmPlay); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [attempt]);

  if (Play) return <Play {...props} />;
  if (!failed) return <p className="p-4 text-sm">Đang tải…</p>;
  return (
    <p role="alert" className="p-4 text-sm">Chưa tải được trò chơi. Bài đang viết vẫn còn nguyên.{' '}
      <button type="button" className="underline cursor-pointer" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>Thử lại</button>
    </p>
  );
}
