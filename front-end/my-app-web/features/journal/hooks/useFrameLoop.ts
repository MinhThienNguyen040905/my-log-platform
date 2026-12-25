import { useEffect, useRef } from 'react';

const STEP_MS = 1000 / 60;
/** After a pause (hidden tab, slow device) continue from here instead of replaying the gap. */
const MAX_STEPS = 4;

export interface FrameScene {
  /** Moves the scene by 1/60 second, so speed does not depend on the screen's refresh rate. */
  step: (now: number) => void;
  draw: (now: number) => void;
  dispose?: () => void;
}

/** Runs a scene while the component is mounted. `create` must be stable. */
export function useFrameLoop(create: () => FrameScene | null) {
  const frame = useRef(0);
  useEffect(() => {
    const scene = create();
    if (!scene) return;
    let last = performance.now();
    let owed = 0;
    const tick = (now: number) => {
      owed = Math.min(owed + Math.max(0, now - last), STEP_MS * MAX_STEPS);
      last = now;
      for (; owed >= STEP_MS; owed -= STEP_MS) scene.step(now);
      scene.draw(now);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame.current);
      scene.dispose?.();
    };
  }, [create]);
}

export const prefersStillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
