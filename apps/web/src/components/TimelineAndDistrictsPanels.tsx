import { useEffect, useMemo, useState } from 'react';
import { Clock, Info, Layers, Pause, Play, Search, X } from 'lucide-react';
import type { CityBuilding, CityDistrict, CityModel, TimelineResponse } from '@gitcity/shared-types';
import { useCityStore } from '../stores/cityStore.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface TimelinePanelProps {
  timeline: TimelineResponse | undefined;
  selectedYear: number | null;
  onSelectYear: (year: number) => void;
  onClose: () => void;
}

export function TimelinePanel({
  timeline,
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
      className="fixed z-30 inset-x-3 bottom-20 md:inset-x-auto md:left-4 md:bottom-24 md:w-[30rem] max-h-[62vh] overflow-y-auto rounded-2xl p-4 glass-panel space-y-3"
      data-testid="timeline-panel"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-[var(--accent-primary)]" />
          <div>
            <h2 className="font-display text-base font-bold">City Evolution & Time Travel</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Reconstructed from public repository creation dates & contribution calendar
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

interface DistrictsPanelProps {
  city: CityModel;
  onSelectDistrict: (district: CityDistrict) => void;
  onSelectBuilding: (building: CityBuilding) => void;
  onClose: () => void;
}

export function DistrictsPanel({
  city,
  onSelectDistrict,
  onSelectBuilding,
  onClose,
}: DistrictsPanelProps) {
  const [query, setQuery] = useState('');

  const filteredBuildings = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return city.buildings.slice(0, 12);
    return city.buildings
      .filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          (b.primaryLanguage?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 20);
  }, [city.buildings, query]);

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-30 inset-x-3 bottom-20 md:inset-x-auto md:left-4 md:bottom-24 md:w-[28rem] max-h-[62vh] overflow-y-auto rounded-2xl p-4 glass-panel space-y-3"
      data-testid="districts-panel"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-[var(--accent-primary)]" />
          <h2 className="font-display text-base font-bold">Districts & Repository Finder</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl hover:bg-black/5 cursor-pointer touch-target"
          aria-label="Close districts panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search & focus a repository or language…"
          className="w-full pl-9 pr-3 py-2 rounded-xl text-sm tactile-surface outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
          aria-label="Search repositories in city"
        />
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Technology Districts ({city.districts.length})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {city.districts.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onSelectDistrict(d)}
              className="text-left p-2.5 rounded-xl tactile-surface hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: d.accentColor }}
                />
                <span className="truncate">{d.name}</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 font-mono-stat">
                {d.representedReposCount} repos · ★ {d.totalStars}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Repositories ({filteredBuildings.length})
        </div>
        <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
          {filteredBuildings.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectBuilding(b)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl tactile-surface text-xs hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <span className="font-medium truncate">{b.name}</span>
              <span className="font-mono-stat text-[11px] text-[var(--text-secondary)] shrink-0">
                {b.primaryLanguage ?? '—'} · ★ {b.metrics.stars}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-[11px] text-[var(--text-secondary)] space-y-1">
        <div className="font-semibold text-[var(--text-primary)]">GitHub-to-City Legend</div>
        <div>• Building Height = logarithmic default-branch commits (neutral if unavailable)</div>
        <div>• Rooftop Octahedron = stars received · Side Blocks = forks</div>
        <div>• Cranes = PR activity · Energy Towers = contribution streaks</div>
      </div>
    </div>
  );
}
