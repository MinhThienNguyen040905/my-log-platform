'use client';

import { useCallback, useEffect, useRef } from 'react';
import { prefersStillness, useFrameLoop, type FrameScene } from '../../hooks/useFrameLoop';
import type { PlayTone } from '../../hooks/usePlaySound';

const COLORS = ['#C9B6E4', '#A9CFD8', '#CFE0A6', '#F0C9B4', '#B5C4EA'];
/** Extra reach around a bubble, for fingers. */
const REACH = 8;

type Bubble = { x: number; y: number; radius: number; color: string; phase: number; speed: number; shown: number };
type Burst = { x: number; y: number; radius: number; color: string; age: number };

/** Bubbles that drift up slowly and burst softly when touched. Nothing is counted. */
export function BubbleField({ onTone, onTouch }: { onTone: PlayTone; onTouch: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handlers = useRef({ onTone, onTouch });
  useEffect(() => { handlers.current = { onTone, onTouch }; }, [onTone, onTouch]);

  useFrameLoop(useCallback((): FrameScene | null => {
    const canvas = canvasRef.current;
    const pen = canvas?.getContext('2d');
    if (!canvas || !pen) return null;
    let width = 0;
    let height = 0;
    let bubbles: Bubble[] = [];
    let bursts: Burst[] = [];

    const bubbleAt = (y: number, shown = 0): Bubble => {
      const radius = 20 + Math.random() * 26;
      return {
        x: radius + Math.random() * Math.max(0, width - 2 * radius), y, radius, shown,
        color: COLORS[Math.floor(Math.random() * COLORS.length)], phase: Math.random() * 7, speed: 0.16 + Math.random() * 0.2,
      };
    };
    const centerX = (bubble: Bubble) => bubble.x + (prefersStillness() ? 0 : Math.sin(bubble.phase) * 10);

    const resize = () => {
      if (canvas.clientWidth === width && canvas.clientHeight === height) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.max(11, Math.min(36, Math.floor((width * height) / 11000)));
      bubbles = Array.from({ length: count }, (_, index) => bubbleAt((height * (index + 0.5)) / count, 1));
      bursts = [];
    };

    const burst = (bubble: Bubble) => {
      bursts.push({ x: centerX(bubble), y: bubble.y, radius: bubble.radius, color: bubble.color, age: 0 });
      handlers.current.onTone(520 - bubble.radius * 5, 260, 0.16, 0.05);
      Object.assign(bubble, bubbleAt(prefersStillness() ? Math.random() * height : height + 50));
    };

    const onPointerDown = (event: PointerEvent) => {
      handlers.current.onTouch();
      const box = canvas.getBoundingClientRect();
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      const hit = bubbles.findLast((bubble) => Math.hypot(centerX(bubble) - x, bubble.y - y) < bubble.radius + REACH);
      if (hit) burst(hit);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (event.repeat) return;
      handlers.current.onTouch();
      const visible = bubbles.filter((bubble) => bubble.y > 0 && bubble.y < height);
      if (visible.length) burst(visible[Math.floor(Math.random() * visible.length)]);
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('keydown', onKeyDown);

    return {
      step: () => {
        const still = prefersStillness();
        for (const bubble of bubbles) {
          bubble.shown = Math.min(1, bubble.shown + 0.02);
          if (still) continue;
          bubble.y -= bubble.speed;
          bubble.phase += 0.008;
          if (bubble.y < -bubble.radius) Object.assign(bubble, bubbleAt(height + 50));
        }
        for (const item of bursts) item.age += 0.028;
        bursts = bursts.filter((item) => item.age < 1);
      },
      draw: () => {
        resize();
        if (!width || !height) return;
        const still = prefersStillness();
        const sky = pen.createLinearGradient(0, 0, 0, height);
        sky.addColorStop(0, '#F3EAF8');
        sky.addColorStop(1, '#DCE8EE');
        pen.fillStyle = sky;
        pen.fillRect(0, 0, width, height);
        for (const bubble of bubbles) {
          const x = centerX(bubble);
          const { y, radius } = bubble;
          const skin = pen.createRadialGradient(x - radius * 0.3, y - radius * 0.35, radius * 0.1, x, y, radius);
          skin.addColorStop(0, '#ffffffdd');
          skin.addColorStop(0.55, `${bubble.color}77`);
          skin.addColorStop(1, bubble.color);
          pen.globalAlpha = bubble.shown;
          pen.fillStyle = skin;
          pen.beginPath();
          pen.arc(x, y, radius, 0, 7);
          pen.fill();
          pen.strokeStyle = '#5b557066';
          pen.lineWidth = 1.5;
          pen.stroke();
          pen.strokeStyle = '#fff';
          pen.lineWidth = 3;
          pen.lineCap = 'round';
          pen.beginPath();
          pen.arc(x, y, radius * 0.72, 3.5, 4.4);
          pen.stroke();
        }
        for (const item of bursts) {
          const ring = still ? item.radius : item.radius * (1 + item.age * 0.45);
          pen.globalAlpha = 1 - item.age;
          pen.strokeStyle = item.color;
          pen.lineWidth = 3;
          pen.beginPath();
          pen.arc(item.x, item.y, ring, 0, 7);
          pen.stroke();
          if (still) continue;
          pen.fillStyle = item.color;
          for (let index = 0; index < 7; index++) {
            const angle = index * 0.9 + item.radius;
            pen.beginPath();
            pen.arc(item.x + Math.cos(angle) * ring * 1.12, item.y + Math.sin(angle) * ring * 1.12 + item.age ** 2 * 16, 3 * (1 - item.age) + 0.5, 0, 7);
            pen.fill();
          }
        }
        pen.globalAlpha = 1;
      },
      dispose: () => {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('keydown', onKeyDown);
      },
    };
  }, []));

  return (
    <canvas ref={canvasRef} tabIndex={0} role="button" aria-label="Bong bóng, nhấn Enter để làm vỡ một quả"
      className="absolute inset-0 block h-full w-full touch-none select-none focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-black" />
  );
}
