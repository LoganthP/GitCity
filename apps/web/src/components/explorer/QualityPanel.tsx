import { Gauge, X } from 'lucide-react';
import type { QualityPreset } from '@gitcity/renderer-3d';
import { useCityStore } from '../../stores/cityStore.js';
import { uiOverlayIsolationProps } from '../../utils/uiEvents.js';
import { QUALITY_LABELS } from './ControlDock.js';

const DESCRIPTIONS: Record<QualityPreset, string> = {
  battery: 'Static city, no shadows or traffic. Longest battery life.',
  low: 'Simple lighting with light traffic. For older laptops and phones.',
  balanced: 'Shadows, people and glow at a moderate resolution.',
  high: 'Water reflections, ambient shading and dense scenery.',
  ultra: 'Sharpest shadows and everything on. Needs a dedicated GPU.',
};
const ORDER: QualityPreset[] = ['battery', 'low', 'balanced', 'high', 'ultra'];

export function QualityPanel({ onClose }: { onClose: () => void }) {
  const preset = useCityStore((s) => s.qualityPreset);
  const recommended = useCityStore((s) => s.recommendedPreset);
  const fps = useCityStore((s) => s.measuredFps);
  const setPreset = useCityStore((s) => s.setQualityPreset);

  return (
    <section
      {...uiOverlayIsolationProps}
      aria-label="Rendering quality"
      data-testid="quality-panel"
      className="dock-panel panel-in rounded-2xl p-3 glass-panel"
    >
      <div className="flex items-center justify-between mb-2">
        <h2 className="flex items-center gap-2 text-[15px] font-bold">
          <Gauge className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden /> Rendering quality
        </h2>
        <button type="button" onClick={onClose} className="icon-btn" aria-label="Close rendering quality">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div role="radiogroup" aria-label="Rendering quality preset" className="space-y-1">
        {ORDER.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={preset === id}
            aria-label={QUALITY_LABELS[id]}
            onClick={() => setPreset(id)}
            className={`w-full text-left px-3 py-2 rounded-xl cursor-pointer border ${
              preset === id
                ? 'border-[var(--accent-primary)] bg-[var(--bg-surface-elevated)]'
                : 'border-transparent hover:bg-[var(--bg-hover)]'
            }`}
          >
            <span className="flex items-center justify-between text-sm font-bold">
              {QUALITY_LABELS[id]}
              {fps !== null && recommended === id && (
                <span className="text-xs font-semibold text-[var(--accent-primary)]">Suggested</span>
              )}
            </span>
            <span className="block text-xs leading-snug text-[var(--text-secondary)]">{DESCRIPTIONS[id]}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-xs text-[var(--text-secondary)]">
        {fps !== null
          ? `Running at ${fps} frames per second. Sharpness adjusts by itself to stay smooth.`
          : 'Frame rate appears here once the 3D city has been running for a few seconds.'}
      </p>
    </section>
  );
}
