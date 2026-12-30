import { useEffect, useRef } from 'react';
import { useCityStore } from '../../stores/cityStore.js';

/** Counts up to its value the first time it is shown, then moves between values. */
export function AnimatedNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const still = useCityStore((s) => s.reducedMotion);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = from.current;
    if (still || start === value) {
      el.textContent = value.toLocaleString();
      from.current = value;
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / 900));
      const v = Math.round(start + (value - start) * (1 - (1 - t) ** 4));
      from.current = v;
      el.textContent = v.toLocaleString();
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, still]);
  return <span ref={ref}>{value.toLocaleString()}</span>;
}
