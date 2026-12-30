import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

interface AdaptiveResolutionProps {
  /** Preset pixel-ratio range; resolution moves inside [min × 0.6, max]. */
  range: [number, number];
  enabled: boolean;
}

/**
 * Holds a responsive frame rate by nudging the render resolution. Works on sustained averages with a
 * cool-down so it never oscillates, and leaves React state alone apart from the rare step change.
 */
export function AdaptiveResolution({ range, enabled }: AdaptiveResolutionProps) {
  const setDpr = useThree((s) => s.setDpr);
  const stats = useRef({ time: 0, frames: 0, scale: 1, hold: 0, ceiling: 1 });
  const native = Math.min(range[1], Math.max(range[0], typeof window === 'undefined' ? 1 : window.devicePixelRatio));
  const floor = Math.max(0.6, range[0] * 0.6) / native;

  useEffect(() => {
    stats.current = { time: 0, frames: 0, scale: 1, hold: 2.5, ceiling: 1 };
    setDpr(native);
  }, [native, enabled, setDpr]);

  useFrame((_, delta) => {
    const s = stats.current;
    // Long gaps are tab switches or on-demand idling, not slow rendering.
    if (!enabled || delta > 1.5) return;
    if (s.hold > 0) {
      s.hold -= delta;
      return;
    }
    s.time += delta;
    s.frames += 1;
    if (s.time < 1.6) return;
    const fps = s.frames / s.time;
    s.time = 0;
    s.frames = 0;
    let next = s.scale;
    if (fps < 34) {
      next = Math.max(floor, s.scale - (fps < 22 ? 0.2 : 0.1));
      // Remember what was too much, so recovery does not bounce straight back.
      s.ceiling = Math.max(floor, s.scale - 0.05);
    } else if (fps > 56) {
      next = Math.min(s.ceiling, s.scale + 0.05);
    }
    if (Math.abs(next - s.scale) > 0.01) {
      s.scale = next;
      s.hold = 1.5;
      setDpr(native * next);
    }
  });
  return null;
}
