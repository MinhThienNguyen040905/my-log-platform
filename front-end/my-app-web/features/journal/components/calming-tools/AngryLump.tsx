'use client';

import { useCallback, useEffect, useRef } from 'react';
import { prefersStillness, useFrameLoop, type FrameScene } from '../../hooks/useFrameLoop';
import type { PlayTone } from '../../hooks/usePlaySound';

/** It runs out of air after about a minute or this many hits, whichever comes first. */
const FLAT_AFTER_MS = 60_000;
const FLAT_AFTER_HITS = 60;
const MAX_FEATHERS = 16;
const BODY = 'M58 82Q150 52 242 82Q264 154 242 228Q150 252 58 228Q36 154 58 82Z';

type Face = 'angry' | 'hit' | 'calm';
type Feather = { node: SVGPathElement; x: number; y: number; vx: number; vy: number; angle: number; life: number };

interface AngryLumpProps {
  /** Shown on its tag only. */
  name: string;
  onTone: PlayTone;
  onTouch: () => void;
  onFlat: () => void;
}

/** A pillow character that dents and springs back. Remount it (new `key`) to puff it up again. */
export function AngryLump({ name, onTone, onTouch, onFlat }: AngryLumpProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const handlers = useRef({ onTone, onTouch, onFlat });
  useEffect(() => { handlers.current = { onTone, onTouch, onFlat }; }, [onTone, onTouch, onFlat]);

  useFrameLoop(useCallback((): FrameScene | null => {
    const svg = svgRef.current;
    const body = svg?.querySelector('[data-part="body"]');
    const shadow = svg?.querySelector('[data-part="shadow"]');
    const featherLayer = svg?.querySelector('[data-part="feathers"]');
    if (!svg || !body || !shadow || !featherLayer) return null;
    const faces = [...svg.querySelectorAll<SVGGElement>('[data-face]')];
    const dent = { value: 0, speed: 0 };
    const shift = { value: 0, speed: 0 };
    const tilt = { value: 0, speed: 0 };
    let feathers: Feather[] = [];
    let hits = 0;
    let firstHitAt: number | null = null;
    let lastHitAt = -Infinity;
    let lostAir = 0;

    const hit = (x: number, y: number) => {
      handlers.current.onTouch();
      if (lostAir >= 1) return;
      const now = performance.now();
      firstHitAt ??= now;
      lastHitAt = now;
      hits += 1;
      if (!prefersStillness()) {
        const side = (150 - x) / 100;
        dent.speed += 0.075;
        shift.speed += side * 3.4;
        tilt.speed += side * 1.5;
        for (let count = 0; count < 2 && feathers.length < MAX_FEATHERS; count++) {
          const node = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          node.setAttribute('d', 'M0 0q9-8 20-4q-7 9-20 4z');
          featherLayer.append(node);
          feathers.push({ node, x, y, vx: (Math.random() - 0.5) * 2.4, vy: -1.2 - Math.random(), angle: Math.random() * 360, life: 1 });
        }
      }
      handlers.current.onTone(120 - lostAir * 30, 62, 0.2, 0.22);
    };

    const onPointerDown = (event: PointerEvent) => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      if (point.x > 30 && point.x < 270 && point.y > 50 && point.y < 255) hit(point.x, point.y);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) hit(100 + Math.random() * 100, 140);
    };
    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('keydown', onKeyDown);

    const settle = (spring: { value: number; speed: number }, pull: number, damping: number) => {
      spring.speed = (spring.speed - spring.value * pull) * damping;
      spring.value += spring.speed;
    };

    return {
      step: (now) => {
        if (firstHitAt !== null && lostAir < 1) {
          lostAir = Math.min(1, Math.max((now - firstHitAt) / FLAT_AFTER_MS, hits / FLAT_AFTER_HITS));
          if (lostAir >= 1) handlers.current.onFlat();
        }
        settle(dent, 0.075, 0.86);
        settle(shift, 0.06, 0.88);
        settle(tilt, 0.06, 0.88);
        for (const feather of feathers) {
          feather.vy = Math.min(0.7, feather.vy + 0.045);
          feather.vx *= 0.98;
          feather.x += feather.vx + Math.sin(feather.angle / 28) * 0.5;
          feather.y += feather.vy;
          feather.angle += 1.6;
          feather.life -= 0.006;
          if (feather.life <= 0) feather.node.remove();
        }
        feathers = feathers.filter((feather) => feather.life > 0);
      },
      draw: (now) => {
        const still = prefersStillness();
        const pressed = still ? (now - lastHitAt < 220 ? 0.16 : 0) : Math.max(-0.2, Math.min(0.5, dent.value));
        const scaleX = (1 + lostAir * 0.1) * (1 + pressed * 0.45);
        const scaleY = (1 - lostAir * 0.42) * (1 - pressed);
        body.setAttribute('transform', `translate(${150 + (still ? 0 : shift.value)} 238) rotate(${still ? 0 : tilt.value}) scale(${scaleX} ${scaleY}) translate(-150 -238)`);
        shadow.setAttribute('rx', String(100 * scaleX));
        const face: Face = now - lastHitAt < 340 ? 'hit' : lostAir > 0.75 ? 'calm' : 'angry';
        for (const item of faces) item.style.display = item.dataset.face === face ? '' : 'none';
        for (const feather of feathers) {
          feather.node.setAttribute('transform', `translate(${feather.x} ${feather.y}) rotate(${feather.angle})`);
          feather.node.style.opacity = String(feather.life);
        }
      },
      dispose: () => {
        svg.removeEventListener('pointerdown', onPointerDown);
        svg.removeEventListener('keydown', onKeyDown);
        featherLayer.replaceChildren();
      },
    };
  }, []));

  const tag = name.trim();
  return (
    <svg ref={svgRef} viewBox="0 0 300 300" tabIndex={0} role="button" aria-label="Cục tức bằng gối, nhấn Enter để đập"
      className="absolute inset-0 block h-full w-full cursor-pointer touch-none select-none bg-[linear-gradient(#DCE6E3_0_72%,#C9D5CF_72%)] focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-black">
      <ellipse data-part="shadow" cx="150" cy="246" rx="100" ry="13" fill="#9FB0A8" />
      <g data-part="body" strokeLinecap="round" strokeLinejoin="round">
        <path d="M62 82 38 66l8 30zM238 82l24-16-8 30zM60 226l-24 14 10-32zM240 226l24 14-10-32z" fill="#C96F63" stroke="#1C1B1B" strokeWidth="4" />
        <path d={BODY} fill="#E89486" />
        <path d="M242 82Q264 154 242 228Q150 252 58 228Q52 212 49 196Q150 224 212 196Q236 150 226 77Z" fill="#D67F72" />
        <path d="M76 94Q120 78 168 78" fill="none" stroke="#F8C3B8" strokeWidth="8" />
        <path d={BODY} fill="none" stroke="#1C1B1B" strokeWidth="4" />
        <g fill="none" stroke="#1C1B1B" strokeWidth="6">
          <g data-face="angry"><path d="M94 110l34 12M206 110l-34 12M130 166q20-14 40 0" /><path d="M114 134v3M186 134v3" strokeWidth="13" /></g>
          <g data-face="hit" style={{ display: 'none' }}><path d="M98 118l22 12-22 12M202 118l-22 12 22 12" /><ellipse cx="150" cy="164" rx="10" ry="8" fill="#1C1B1B" /></g>
          <g data-face="calm" style={{ display: 'none' }}><path d="M98 130q14 11 28 0M174 130q14 11 28 0M134 160q16 11 32 0" /></g>
        </g>
        {tag && <g>
          <rect x="82" y="182" width="136" height="34" rx="7" fill="#FFF8EA" stroke="#1C1B1B" strokeWidth="3" />
          <text x="150" y="206" textAnchor="middle" className="font-hand" fontSize={tag.length > 13 ? 15 : tag.length > 9 ? 18 : 22} fill="#1C1B1B">{tag}</text>
        </g>}
      </g>
      <g data-part="feathers" fill="#fff" stroke="#8b9b94" strokeWidth="1.5" />
    </svg>
  );
}
