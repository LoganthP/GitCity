import { useSyncExternalStore } from 'react';
import type { QualityPreset } from '@gitcity/renderer-3d';
import type { WarmupMessage, WarmupRequest } from '../workers/shaderWarmup.worker.js';

const MANIFESTS = import.meta.glob<string>('../assets/shaders/*.json', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** Never keep someone from their city longer than this; the scene works without the warm-up. */
const MAX_WAIT_MS = 25_000;

export interface WarmupState {
  ready: boolean;
  /** Finished and total shader programs, counted by the graphics driver. Total is 0 until known. */
  done: number;
  total: number;
  /** True once the driver confirmed real GPU rendering with parallel shader compilation. */
  accelerated: boolean;
}

const IDLE: WarmupState = { ready: false, done: 0, total: 0, accelerated: false };
const states = new Map<QualityPreset, WarmupState>();
const listeners = new Set<() => void>();

function setState(preset: QualityPreset, next: WarmupState) {
  states.set(preset, next);
  for (const notify of listeners) notify();
}

function finish(preset: QualityPreset) {
  setState(preset, { ...(states.get(preset) ?? IDLE), ready: true });
}

/** Starts compiling a preset's shaders in the background. Safe to call repeatedly. */
export function warmShaders(preset: QualityPreset) {
  if (states.has(preset)) return;
  // Battery saver compiles exactly the shaders Low does.
  const url = MANIFESTS[`../assets/shaders/${preset === 'battery' ? 'low' : preset}.json`];
  if (!url || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    setState(preset, { ...IDLE, ready: true });
    return;
  }
  setState(preset, IDLE);
  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/shaderWarmup.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    finish(preset);
    return;
  }
  const stop = () => {
    window.clearTimeout(timeout);
    worker.terminate();
    finish(preset);
  };
  const timeout = window.setTimeout(stop, MAX_WAIT_MS);
  worker.onerror = stop;
  worker.onmessage = (event: MessageEvent<WarmupMessage>) => {
    const message = event.data;
    if (message.type === 'progress') {
      setState(preset, { ready: false, done: message.done, total: message.total, accelerated: true });
    } else {
      stop();
    }
  };
  worker.postMessage({ url: new URL(url, window.location.href).href } satisfies WarmupRequest);
}

export function useShaderWarmup(preset: QualityPreset): WarmupState {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => states.get(preset) ?? IDLE,
  );
}

const USES_POST_EFFECTS: ReadonlySet<QualityPreset> = new Set(['balanced', 'high', 'ultra']);

/**
 * Loads the 3D scene's code. The post-processing chunk is fetched with it: when it arrives after the
 * first frame, every surface shader has to be compiled a second time.
 */
export async function loadCityScene(preset: QualityPreset) {
  const [scene] = await Promise.all([
    import('../scene/CityScene3D.js'),
    USES_POST_EFFECTS.has(preset) ? import('../scene/PostEffects.js') : undefined,
  ]);
  return scene;
}

/** Downloads the scene and starts its shaders ahead of time, once the current page is idle. */
export function preloadScene(preset: QualityPreset) {
  const start = () => {
    void loadCityScene(preset).catch(() => {});
    warmShaders(preset);
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 1500 });
  else setTimeout(start, 300);
}
