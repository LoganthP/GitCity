import { useEffect, useRef } from 'react';
import { useCityStore } from '../../stores/cityStore.js';

/** Small animation toolkit for the landing page: one frame loop, no React renders per frame. */
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - (1 - t) ** 4;
export const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
/** Moves `value` towards `goal` at a pace that does not depend on the frame rate. */
export const approach = (value: number, goal: number, perSecond: number, dt: number) =>
  goal + (value - goal) * Math.exp(-perSecond * dt);

export interface Pointer {
  /** -0.5..0.5 across the window, eased. */
  x: number;
  y: number;
  /** Raw client position. */
  px: number;
  py: number;
}

type Draw = (now: number, dt: number, pointer: Pointer) => void;
const draws = new Set<Draw>();
const pointer: Pointer = { x: 0, y: 0, px: -1e4, py: -1e4 };
let raw = { x: 0, y: 0 };
let raf = 0;
let last = 0;

const onPointer = (e: PointerEvent) => {
  if (e.pointerType === 'touch') return;
  raw = { x: e.clientX / window.innerWidth - 0.5, y: e.clientY / window.innerHeight - 0.5 };
  pointer.px = e.clientX;
  pointer.py = e.clientY;
};

function loop(now: number) {
  const dt = Math.min(0.06, (now - last) / 1000 || 0.016);
  last = now;
  pointer.x = approach(pointer.x, raw.x, 5, dt);
  pointer.y = approach(pointer.y, raw.y, 5, dt);
  for (const draw of draws) draw(now, dt, pointer);
  raf = draws.size > 0 ? requestAnimationFrame(loop) : 0;
}

export function useMotionAllowed() {
  return !useCityStore((s) => s.reducedMotion);
}

/** Runs `draw` every frame while `active`; `draw` may change between renders. */
export function useFrameLoop(draw: Draw, active: boolean) {
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });
  useEffect(() => {
    if (!active) return;
    const run: Draw = (...args) => latest.current(...args);
    if (draws.size === 0) window.addEventListener('pointermove', onPointer, { passive: true });
    draws.add(run);
    if (!raf) raf = requestAnimationFrame(loop);
    return () => {
      draws.delete(run);
      if (draws.size === 0) window.removeEventListener('pointermove', onPointer);
    };
  }, [active]);
}

/** Lets a control lean towards the pointer and spring back when it leaves. */
export function useMagnetic<T extends HTMLElement>(strength = 0.22) {
  const ref = useRef<T>(null);
  const allowed = useMotionAllowed();
  useEffect(() => {
    const el = ref.current;
    if (!el || !allowed || !window.matchMedia('(hover: hover)').matches) return;
    const lean = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.translate = `${(e.clientX - r.left - r.width / 2) * strength}px ${(e.clientY - r.top - r.height / 2) * strength * 1.5}px`;
    };
    const rest = () => {
      el.style.translate = '';
    };
    el.addEventListener('pointermove', lean);
    el.addEventListener('pointerleave', rest);
    return () => {
      rest();
      el.removeEventListener('pointermove', lean);
      el.removeEventListener('pointerleave', rest);
    };
  }, [allowed, strength]);
  return ref;
}
