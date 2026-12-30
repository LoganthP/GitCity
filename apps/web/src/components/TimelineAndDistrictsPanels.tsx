import { useEffect } from 'react';
import { Clock, Info, Pause, Play, X } from 'lucide-react';
import type { TimelineResponse } from '@gitcity/shared-types';
import { useCityStore } from '../stores/cityStore.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface TimelinePanelProps {
  timeline: TimelineResponse | undefined;
  loading?: boolean;
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
  onClose: () => void;
}

export function TimelinePanel({
  timeline,
  loading = false,
  selectedYear,
  onSelectYear,
  onClose,
}: TimelinePanelProps) {
  const monthIndex = useCityStore((s) => s.timelineMonthIndex);
  const playing = useCityStore((s) => s.timelinePlaying);
  const speed = useCityStore((s) => s.timelineSpeed);
  const setMonthIndex = useCityStore((s) => s.setTimelineMonthIndex);
  const setPlaying = useCityStore((s) => s.setTimelinePlaying);
  const setSpeed = useCityStore((s) => s.setTimelineSpeed);

  useEffect(() => {
    if (!playing) return;
    const intervalMs = Math.round(900 / speed);
    const id = window.setInterval(() => {
      const current = useCityStore.getState().timelineMonthIndex;
      if (current >= 11) {
        setPlaying(false);
      } else {
        setMonthIndex(current + 1);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, speed, setMonthIndex, setPlaying]);

  const frame = timeline?.frames[monthIndex];

  return (
    <div
      {...uiOverlayIsolationProps}
      className="dock-panel panel-in rounded-2xl p-4 glass-panel space-y-3"
      data-testid="timeline-panel"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-[var(--accent-primary)]" />
          <div>
            <h2 className="font-display text-base font-bold">City timeline</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Rebuilt from repository creation dates and the contribution calendar
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            setMonthIndex(11);
            onClose();
          }}
          className="p-2 rounded-xl hover:bg-black/5 cursor-pointer touch-target"
          aria-label="Close timeline"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!timeline && (
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          {loading ? 'Loading the timeline…' : 'No timeline is available for this profile.'}
        </p>
      )}

      {timeline && (
        <>
          {timeline.availableYears.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {timeline.availableYears.slice(-6).map((yr) => {
                const active = (selectedYear ?? timeline.selectedYear) === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => onSelectYear(yr)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-stat cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-primary)] text-white font-semibold'
                        : 'tactile-surface'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!playing && monthIndex >= 11) setMonthIndex(0);
                setPlaying(!playing);
              }}
              className="p-2.5 rounded-xl bg-[var(--accent-primary)] text-white cursor-pointer touch-target"
              aria-label={playing ? 'Pause timeline' : 'Play timeline'}
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <input
              type="range"
              min={0}
              max={11}
              value={monthIndex}
              onChange={(e) => {
                setPlaying(false);
                setMonthIndex(Number(e.target.value));
              }}
              className="flex-1 accent-[var(--accent-primary)]"
              aria-label="Timeline month scrubber"
            />

            <div className="flex gap-1">
              {([0.5, 1, 2] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setSpeed(spd)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-mono-stat cursor-pointer ${
                    speed === spd ? 'bg-[var(--accent-secondary)] text-white' : 'tactile-surface'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          {frame && (
            <div className="p-3 rounded-xl tactile-surface space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm">{frame.label}</span>
                <span className="font-mono-stat text-xs text-[var(--accent-primary)]">
                  {frame.cumulativeRepositories} repositories built
                </span>
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Contributions this month:{' '}
                <span className="font-mono-stat font-semibold text-[var(--text-primary)]">
                  {frame.contributionsInPeriod !== null
                    ? frame.contributionsInPeriod.toLocaleString()
                    : 'Unavailable for period'}
                </span>
              </div>
              {frame.newRepositoriesInPeriod.length > 0 && (
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Constructed in {frame.label}:{' '}
                  <span className="font-medium text-[var(--text-primary)]">
                    {frame.newRepositoriesInPeriod.slice(0, 4).join(', ')}
                    {frame.newRepositoriesInPeriod.length > 4
                      ? ` +${frame.newRepositoriesInPeriod.length - 4} more`
                      : ''}
                  </span>
                </div>
              )}
              {frame.milestones.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {frame.milestones.map((m) => (
                    <span
                      key={m}
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="text-[10px] leading-relaxed text-[var(--text-secondary)] flex gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{timeline.completenessNote}</span>
          </p>
        </>
      )}
    </div>
  );
}

export { DistrictsPanel } from './explorer/DistrictsPanel.js';
