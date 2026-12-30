import { memo, useMemo, useState } from 'react';
import { BarChart3, X } from 'lucide-react';
import type { CityDistrict, CityModel } from '@gitcity/shared-types';
import { summariseDistricts } from '../utils/cityData.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface AnalyticsDrawerProps {
  city: CityModel;
  onSelectDistrict: (district: CityDistrict) => void;
  onClose: () => void;
}

type Metric = 'repos' | 'stars' | 'forks' | 'commits';
const METRICS: Array<{ id: Metric; label: string }> = [
  { id: 'repos', label: 'Repos' },
  { id: 'stars', label: 'Stars' },
  { id: 'forks', label: 'Forks' },
  { id: 'commits', label: 'Commits' },
];

function Bar({ label, value, max, swatch, detail }: { label: string; value: number | null; max: number; swatch: string; detail?: string }) {
  return (
    <span className="block w-full">
      <span className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="flex items-center gap-1.5 min-w-0 font-semibold">
          <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: swatch }} aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 font-mono-stat">
          {value === null ? <span className="text-[var(--text-secondary)]">Not available</span> : value.toLocaleString()}
          {detail && <span className="ml-1.5 text-[var(--text-secondary)]">{detail}</span>}
        </span>
      </span>
      <span className="block h-1.5 mt-1 rounded-full bg-[var(--bg-hover)] overflow-hidden" aria-hidden>
        <span
          className="block h-full rounded-full bg-[var(--accent-primary)] grow-bar"
          style={{ width: value ? `max(4px, ${(value / (max || 1)) * 100}%)` : 0 }}
        />
      </span>
    </span>
  );
}

export const AnalyticsDrawer = memo(function AnalyticsDrawer({ city, onSelectDistrict, onClose }: AnalyticsDrawerProps) {
  const [metric, setMetric] = useState<Metric>('repos');
  const districts = useMemo(
    () => summariseDistricts(city).sort((a, b) => (b[metric] ?? -1) - (a[metric] ?? -1)),
    [city, metric],
  );
  const { stats, calendarPark } = city;
  const topLanguage = Math.max(...city.languageBreakdown.map((l) => l.repoCount), 1);
  const topDistrict = Math.max(...districts.map((d) => d[metric] ?? 0), 1);
  const calendarOnly = (value: string) => (calendarPark.available ? value : 'Not available');

  const facts: Array<[string, string]> = [
    ['Contributions', stats.totalContributions !== null ? stats.totalContributions.toLocaleString() : 'Not available'],
    ['Commits, all repositories', stats.totalCommits !== null ? stats.totalCommits.toLocaleString() : 'Not available'],
    ['Longest streak', calendarOnly(`${stats.longestStreak} days`)],
    ['Current streak', calendarOnly(`${stats.currentStreak} days`)],
    ['Active days', calendarOnly(stats.activeDays.toLocaleString())],
    ['Forks received', stats.totalForks.toLocaleString()],
  ];

  return (
    <section
      {...uiOverlayIsolationProps}
      aria-label="City analytics"
      data-testid="analytics-drawer"
      className="dock-panel panel-in rounded-2xl glass-panel"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between p-3 pb-2 rounded-t-2xl bg-[var(--bg-surface-glass)] border-b border-[var(--border-subtle)]">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <BarChart3 className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden /> Analytics
        </h2>
        <button type="button" onClick={onClose} className="icon-btn" aria-label="Close analytics">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-5">
        <dl className="grid grid-cols-2 gap-x-6 text-[13px]">
          {facts.map(([label, value]) => (
            <div key={label} className="py-1.5 border-b border-[var(--border-subtle)]">
              <dt className="text-[var(--text-secondary)]">{label}</dt>
              <dd className={`font-mono-stat ${value === 'Not available' ? 'text-[var(--text-secondary)]' : 'text-lg leading-tight font-bold'}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <div>
          <h3 className="mb-2 text-sm font-bold">Repositories by main language</h3>
          <ul className="space-y-2">
            {city.languageBreakdown.map((l) => (
              <li key={l.language}>
                <Bar label={l.language} value={l.repoCount} max={topLanguage} swatch={l.color} detail={`${Math.round(l.percentage)}%`} />
              </li>
            ))}
          </ul>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-sm font-bold">Compare districts</h3>
            <div role="radiogroup" aria-label="District measure" className="flex rounded-xl p-0.5 bg-[var(--bg-hover)]">
              {METRICS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={metric === m.id}
                  onClick={() => setMetric(m.id)}
                  className={`px-2 py-1 rounded-lg text-xs font-bold cursor-pointer ${metric === m.id ? 'bg-[var(--bg-surface)] shadow-sm' : ''}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <ul className="-mx-2">
            {districts.map((d) => (
              <li key={d.district.id}>
                <button
                  type="button"
                  onClick={() => onSelectDistrict(d.district)}
                  className="w-full px-2 py-1.5 rounded-xl text-left cursor-pointer hover:bg-[var(--bg-hover)]"
                >
                  <Bar label={d.district.name} value={d[metric]} max={topDistrict} swatch={d.district.accentColor} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        {stats.aggregatedClustersCount > 0 && (
          <p className="text-xs text-[var(--text-secondary)]">
            This is a large profile, so {stats.representedRepositories.toLocaleString()} repositories share{' '}
            {stats.totalBuildings.toLocaleString()} buildings. {stats.aggregatedClustersCount} of them stand for several repositories.
          </p>
        )}
      </div>
    </section>
  );
});
