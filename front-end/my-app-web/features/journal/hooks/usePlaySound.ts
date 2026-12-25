import { useCallback, useEffect, useRef, useState } from 'react';

export type PlayTone = (fromHz: number, toHz: number, seconds: number, volume: number) => void;

/** Short soft sounds for Chơi dịu, made on the device. Off until the user turns them on; never remembered. */
export function usePlaySound() {
  const [on, setOn] = useState(false);
  const context = useRef<AudioContext | null>(null);

  useEffect(() => () => {
    void context.current?.close().catch(() => {});
    context.current = null;
  }, []);

  const toggle = useCallback(() => {
    if (on) { setOn(false); return; }
    try {
      context.current ??= new AudioContext();
      void context.current.resume().catch(() => {});
      setOn(true);
    } catch { /* no Web Audio: stay silent */ }
  }, [on]);

  const play = useCallback<PlayTone>((fromHz, toHz, seconds, volume) => {
    const audio = context.current;
    if (!on || !audio) return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.setValueAtTime(fromHz, now);
    oscillator.frequency.exponentialRampToValueAtTime(toHz, now + seconds);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(now + seconds + 0.02);
  }, [on]);

  return { on, toggle, play };
}
