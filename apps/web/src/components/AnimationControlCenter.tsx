import {
  Film,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Sun,
  X,
} from 'lucide-react';
import type { CinematicTourType } from '@gitcity/renderer-3d';
import type { DayNightPhase } from '@gitcity/shared-types';
import { type ParkAnimationMode, useCityStore } from '../stores/cityStore.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface AnimationControlCenterProps {
  /** Which half to show: movement, tours and the park, or the time of day. */
  section: 'motion' | 'daynight';
  onClose: () => void;
}

const DAY_NIGHT_PHASES: Array<{ id: DayNightPhase; label: string }> = [
  { id: 'auto', label: 'Theme default' },
  { id: 'sunrise', label: 'Sunrise' },
  { id: 'daylight', label: 'Daylight' },
  { id: 'golden_hour', label: 'Golden hour' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'blue_hour', label: 'Blue hour' },
  { id: 'night', label: 'Night' },
];

const TOUR_MODES: Array<{ id: CinematicTourType; label: string }> = [
  { id: 'overview', label: 'City Overview' },
  { id: 'isometric_flyover', label: 'Isometric Flyover' },
  { id: 'district_tour', label: 'District Tour' },
  { id: 'park_tour', label: 'Contribution Park Tour' },
  { id: 'spotlight', label: 'Repository Spotlight' },
  { id: 'monument_tour', label: 'Monument Tour' },
  { id: 'ground_level', label: 'Ground-Level Cruise' },
  { id: 'orbit_showcase', label: 'Orbit Showcase' },
];

const PARK_MODES: Array<{ id: ParkAnimationMode; label: string }> = [
  { id: 'wave', label: 'Wave' },
  { id: 'construction', label: 'Rise' },
  { id: 'chronological', label: 'Chrono' },
  { id: 'static', label: 'Static' },
];

export function AnimationControlCenter({ section, onClose }: AnimationControlCenterProps) {
  const store = useCityStore();

  const formatClock = (hours: number) => {
    const h = Math.floor(hours) % 24;
    const m = Math.round((hours - Math.floor(hours)) * 60) % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  return (
    <div
      {...uiOverlayIsolationProps}
      className="dock-panel panel-in rounded-2xl p-4 glass-panel space-y-4"
      data-testid="animation-control-center"
      aria-label={section === 'motion' ? 'Animations' : 'Day and night'}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {section === 'motion' ? (
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden />
          ) : (
            <Sun className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden />
          )}
          <h2 className="text-[15px] font-bold">{section === 'motion' ? 'Animations' : 'Day and night'}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
          aria-label="Close animation controls"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {section === 'daynight' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-amber-500" /> Cycle through the day
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => store.setDayNightAutoCycle(!store.dayNightAutoCycle)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                    store.dayNightAutoCycle
                      ? 'bg-[var(--accent-secondary)] text-white'
                      : 'tactile-surface'
                  }`}
                >
                  {store.dayNightAutoCycle ? 'Cycle On' : 'Auto Cycle'}
                </button>
                <button
                  type="button"
                  onClick={store.resetDayNight}
                  className="p-1.5 rounded-lg tactile-surface cursor-pointer"
                  aria-label="Reset day night lighting"
                  title="Reset to theme default"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Solar Time</span>
                <span className="font-mono-stat">{formatClock(store.dayNightTimeHours)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={23.75}
                step={0.25}
                value={store.dayNightTimeHours}
                onChange={(e) => store.setDayNightTimeHours(Number(e.target.value))}
                aria-label="Day and night time slider"
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>

            <div className="grid grid-cols-3 gap-1">
              {DAY_NIGHT_PHASES.map((ph) => (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => store.setDayNightPhase(ph.id)}
                  className={`py-1 px-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    store.dayNightPhase === ph.id && !store.dayNightAutoCycle
                      ? 'bg-[var(--accent-primary)] text-white font-semibold'
                      : 'tactile-surface'
                  }`}
                >
                  {ph.label}
                </button>
              ))}
            </div>
          </div>
      )}

      {section === 'motion' && (
        <>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl tactile-surface">
              <span className="font-semibold">All animations</span>
              <input
                type="checkbox"
                checked={store.animationControls.master}
                onChange={(e) => store.updateAnimationControls({ master: e.target.checked })}
                aria-label="Master animation toggle"
                className="accent-[var(--accent-primary)] w-4 h-4"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['vehicles', 'Vehicles & Rail'],
                  ['pedestrians', 'Pedestrians'],
                  ['environment', 'Environment & Sky'],
                  ['buildingLights', 'Building Lights'],
                  ['parkAnimation', 'Calendar Park'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between p-2 rounded-xl tactile-surface cursor-pointer"
                >
                  <span className="truncate pr-1">{label}</span>
                  <input
                    type="checkbox"
                    checked={store.animationControls[key]}
                    disabled={!store.animationControls.master}
                    onChange={(e) => store.updateAnimationControls({ [key]: e.target.checked })}
                    className="accent-[var(--accent-primary)] w-3.5 h-3.5"
                  />
                </label>
              ))}
              <label className="flex items-center justify-between p-2 rounded-xl tactile-surface cursor-pointer">
                <span className="truncate pr-1">Reduced Motion</span>
                <input
                  type="checkbox"
                  checked={store.reducedMotion}
                  onChange={(e) => store.setReducedMotion(e.target.checked)}
                  className="accent-[var(--accent-primary)] w-3.5 h-3.5"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1">
                <Sliders className="w-3 h-3" /> Global Speed
              </span>
              <div className="flex gap-1">
                {([0.5, 1, 2] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => store.setAnimationSpeed(spd)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono-stat cursor-pointer ${
                      store.animationSpeed === spd
                        ? 'bg-[var(--accent-primary)] text-white font-semibold'
                        : 'tactile-surface'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Contribution Park Animation Controls */}
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Contribution park</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => store.setParkAnimationPlaying(!store.parkAnimationPlaying)}
                  className="p-1.5 rounded-lg tactile-surface cursor-pointer"
                  aria-label={store.parkAnimationPlaying ? 'Pause park animation' : 'Play park animation'}
                >
                  {store.parkAnimationPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {PARK_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    store.setParkAnimationMode(m.id);
                    if (m.id !== 'static') store.setParkAnimationPlaying(true);
                  }}
                  className={`py-1.5 rounded-lg text-[11px] cursor-pointer ${
                    store.parkAnimationMode === m.id
                      ? 'bg-[var(--accent-primary)] text-white font-semibold'
                      : 'tactile-surface'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-[var(--accent-secondary)]" /> Cinematic Tours
              </span>
              {store.cameraMode === 'cinematic' && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => store.setCinematicPlaying(!store.cinematicPlaying)}
                    className="p-1.5 rounded-lg tactile-surface cursor-pointer"
                    aria-label={store.cinematicPlaying ? 'Pause tour' : 'Resume tour'}
                  >
                    {store.cinematicPlaying ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setCameraMode('isometric')}
                    className="p-1.5 rounded-lg bg-red-500/15 text-red-600 dark:text-red-300 cursor-pointer"
                    aria-label="Stop cinematic tour"
                  >
                    <Square className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <select
              aria-label="Select cinematic tour route"
              value={store.cinematicTourType}
              onChange={(e) => store.setCinematicTourType(e.target.value as CinematicTourType)}
              className="w-full p-2 rounded-xl tactile-surface text-xs"
            >
              {TOUR_MODES.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  {tm.label}
                </option>
              ))}
            </select>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => store.setCinematicTourType(store.cinematicTourType)}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold cursor-pointer"
              >
                {store.cameraMode === 'cinematic' ? 'Restart Tour' : 'Start Guided Tour'}
              </button>
              <div className="flex gap-1">
                {([0.5, 1, 2] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => store.setCinematicSpeed(spd)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-mono-stat cursor-pointer ${
                      store.cinematicSpeed === spd
                        ? 'bg-[var(--accent-secondary)] text-white'
                        : 'tactile-surface'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
