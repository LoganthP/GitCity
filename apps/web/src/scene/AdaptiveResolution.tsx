import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type * as THREE from 'three';

/** Current render resolution as a share of the display's own. Lives with the canvas's owner. */
export interface ResolutionState {
  scale: number;
  /** Highest scale that has not yet proved too slow. */
  ceiling: number;
}

interface AdaptiveResolutionProps {
  /** Preset pixel-ratio range; resolution moves inside [min × 0.6, max]. */
  range: [number, number];
  enabled: boolean;
  state: ResolutionState;
  /** Reports the pixel ratio in use, so a re-render of the canvas keeps it. */
  onPixelRatio: (dpr: number) => void;
}

const WINDOW_S = 0.7;
const SMOOTH_FPS = 50;
/** Under load the sun's shadows are redrawn this seldom; between redraws only moving traffic lags. */
const LIGHT_SHADOW_EVERY = 6;

export const nativePixelRatio = (range: [number, number]) =>
  Math.min(range[1], Math.max(range[0], typeof window === 'undefined' ? 1 : window.devicePixelRatio));

/**
 * Holds a responsive frame rate. Under load it first spreads out the two scene passes nobody sees
 * directly (shadow map and water reflection), never both in one frame, and then lowers the render
 * resolution. The result is remembered, so moving the camera never starts again from full resolution.
 */
export function AdaptiveResolution({ range, enabled, state, onPixelRatio }: AdaptiveResolutionProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const setDpr = useThree((s) => s.setDpr);
  const native = nativePixelRatio(range);
  const floor = Math.max(0.6, range[0] * 0.6) / native;
  const meter = useRef({ time: 0, frames: 0, hold: 0.5, steady: 0, light: false, frame: 0, shadow: -99, reflection: -99, before: 0, beforeScale: 0, patience: 0 });

  useEffect(() => {
    state.scale = Math.min(1, Math.max(floor, state.scale));
    meter.current.time = 0;
    meter.current.frames = 0;
    onPixelRatio(native * state.scale);
    setDpr(native * state.scale);
  }, [native, floor, enabled, state, onPixelRatio, setDpr]);

  // The reflection is drawn from the water mesh's own render hook, so that is where to pace it.
  const water = useRef<{ mesh: THREE.Object3D; draw: THREE.Object3D['onBeforeRender'] } | null>(null);
  useEffect(
    () => () => {
      if (water.current) water.current.mesh.onBeforeRender = water.current.draw;
      water.current = null;
    },
    [],
  );

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useFrame((_, delta) => {
    const m = meter.current;
    m.frame += 1;

    if (m.light && enabled) {
      if (gl.shadowMap.needsUpdate) {
        if (m.frame - m.shadow < LIGHT_SHADOW_EVERY) gl.shadowMap.needsUpdate = false;
        else m.shadow = m.frame;
      }
      const mesh = water.current?.mesh.parent ? null : scene.getObjectByName('water');
      if (mesh) {
        const draw = mesh.onBeforeRender;
        water.current = { mesh, draw };
        mesh.onBeforeRender = function paced(...args) {
          const now = meter.current;
          const resting = now.frame === now.shadow || now.frame - now.reflection < 2;
          if (now.light && enabledRef.current && resting) return;
          now.reflection = now.frame;
          draw.apply(this, args);
        };
      }
    }

    // Long gaps are tab switches or on-demand idling, not slow rendering.
    if (!enabled || delta > 1) return;
    if (m.hold > 0) {
      m.hold -= delta;
      return;
    }
    m.time += delta;
    m.frames += 1;
    if (m.time < WINDOW_S) return;
    const fps = m.frames / m.time;
    m.time = 0;
    m.frames = 0;

    let next = state.scale;
    if (m.patience > 0) m.patience -= 1;
    if (m.beforeScale > 0) {
      // A step down that bought nothing means something else sets the pace, such as a browser holding
      // 30 fps to save power. Take the sharper picture back and leave it for a while.
      const helped = fps > m.before * 1.08;
      const wanted = m.beforeScale;
      m.beforeScale = 0;
      if (!helped) {
        m.patience = 30;
        state.ceiling = 1;
        next = wanted;
      }
    }
    if (next !== state.scale) {
      // Restoring; judged above.
    } else if (fps < SMOOTH_FPS) {
      m.steady = 0;
      if (!m.light) {
        m.light = true;
        m.hold = 0.3;
        return;
      }
      if (state.scale <= floor + 0.005 || m.patience > 0) return;
      m.before = fps;
      m.beforeScale = state.scale;
      next = Math.max(floor, state.scale * Math.max(0.72, Math.min(0.94, Math.sqrt(fps / 58))));
      // Remember what was too much, so recovery does not bounce straight back.
      state.ceiling = Math.max(floor, state.scale - 0.03);
    } else if (fps > 57) {
      m.steady += 1;
      if (m.steady >= 3) next = Math.min(state.ceiling, state.scale + 0.08);
    } else {
      m.steady = 0;
    }
    if (Math.abs(next - state.scale) > 0.01) {
      state.scale = next;
      m.steady = 0;
      m.hold = 0.35;
      onPixelRatio(native * next);
      setDpr(native * next);
    }
  });
  return null;
}
