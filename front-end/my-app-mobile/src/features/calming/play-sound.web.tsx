import { useCallback, useEffect, useState } from 'react';
import { TONE_SCRIPT, type PlaySound, type PlayTone } from './play-sound-script';

declare global { interface Window { mylogTone?: { start: () => void; stop: () => void; play: PlayTone } } }

/** Bản Expo web: chạy thẳng script Web Audio trong trang. */
export function usePlaySound(): PlaySound {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return undefined;
    // Script cố định trong repo, không có dữ liệu người dùng.
    if (!window.mylogTone) new Function(TONE_SCRIPT)();
    window.mylogTone?.start();
    return () => window.mylogTone?.stop();
  }, [on]);
  const toggle = useCallback(() => setOn((value) => !value), []);
  const play = useCallback<PlayTone>((...tone) => window.mylogTone?.play(...tone), []);
  return { host: null, on, toggle, play };
}
