import { Check } from 'lucide-react';
import type { QualityPreset } from '@gitcity/renderer-3d';
import type { WarmupState } from '../../services/scenePreload.js';
import { QUALITY_LABELS } from './ControlDock.js';

function Spinner() {
  return (
    <span className="w-4 h-4 shrink-0 rounded-full border-2 border-[var(--accent-primary)] border-t-transparent animate-spin" aria-hidden />
  );
}

/** Shown before there is any city to draw. The later stages are listed so the wait has a shape. */
export function FetchingScreen({ username }: { username: string | null }) {
  const stages = ['Fetching GitHub data', 'Preparing city', 'Initializing 3D view'];
  return (
    <div className="w-full h-full flex items-center justify-center p-6" data-testid="city-loading" role="status">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold">Building @{username}’s city</h1>
        <ol className="mt-4 space-y-2.5 text-[15px]">
          {stages.map((stage, i) => (
            <li key={stage} className={`flex items-center gap-3 ${i === 0 ? 'font-bold' : 'text-[var(--text-secondary)]'}`}>
              {i === 0 ? <Spinner /> : <span className="w-4 h-4 rounded-full border-2 border-[var(--border-subtle)]" aria-hidden />}
              {stage}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[13px] text-[var(--text-secondary)]">
          The first visit to a profile reads every public repository, which can take a few seconds.
        </p>
      </div>
    </div>
  );
}

interface SceneProgressProps {
  warmup: WarmupState;
  preset: QualityPreset;
  switching: boolean;
  failed: boolean;
  mounting: boolean;
}

/** Small notice over the 2D city while the 3D one gets ready. The count comes from the GPU driver. */
export function SceneProgress({ warmup, preset, switching, failed, mounting }: SceneProgressProps) {
  const counting = !warmup.ready && warmup.total > 0;
  const title = failed
    ? 'The 3D view could not be loaded'
    : switching
      ? `Switching to ${QUALITY_LABELS[preset]} quality`
      : 'Initializing 3D view';
  const detail = failed
    ? 'Showing the 2D city. Reload the page to try again.'
    : counting
      ? `${warmup.done} of ${warmup.total} graphics programs compiled`
      : mounting
        ? 'Drawing the first frame'
        : 'Loading the 3D engine';
  return (
    <div
      role="status"
      data-testid="scene-progress"
      className="fixed z-10 bottom-[var(--bottom)] left-1/2 -translate-x-1/2 mb-1 w-72 max-w-[calc(100vw-6rem)] rounded-2xl glass-panel px-3.5 py-2.5 pointer-events-none"
    >
      <div className="flex items-center gap-2.5 text-[13px] font-bold">
        {!failed && <Spinner />}
        {title}
      </div>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)] font-mono-stat">{detail}</p>
      {!switching && !failed && (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--text-secondary)]">
          <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden /> GitHub data ready, so you can explore now
        </p>
      )}
      {counting && (
        <div className="mt-2 h-1.5 rounded-full bg-[var(--bg-hover)] overflow-hidden" aria-hidden>
          <div
            className="h-full bg-[var(--accent-primary)] transition-[width] duration-200"
            style={{ width: `${(warmup.done / warmup.total) * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
