import { useCallback, useEffect, useState } from 'react';
import { AMBIENT_SCRIPT } from './ambient-script';
import type { AmbientPlayer } from './ambient-player';

type Api = { play: (id: string) => boolean; stop: () => Promise<void> };
declare global { interface Window { mylogAmbient?: Api } }

/** Bản Expo web: chạy thẳng script Web Audio trong trang. */
export function useAmbientPlayer(): AmbientPlayer {
  const [playing, setPlaying] = useState<string | null>(null);
  const api = () => {
    // Script tự chạy do repo sinh ra (scripts/generate-ambient.mjs), không có dữ liệu người dùng.
    if (!window.mylogAmbient) new Function(AMBIENT_SCRIPT)();
    return window.mylogAmbient;
  };
  const play = useCallback((trackId: string) => { api()?.play(trackId); setPlaying(trackId); }, []);
  const stop = useCallback(() => { void window.mylogAmbient?.stop(); setPlaying(null); }, []);
  useEffect(() => () => { void window.mylogAmbient?.stop(); }, []);
  return { host: null, playing, play, stop };
}
