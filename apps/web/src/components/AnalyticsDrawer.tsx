import { BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CityModel } from '@gitcity/shared-types';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface AnalyticsDrawerProps {
  city: CityModel;
  open: boolean;
  onToggle: () => void;
}

export function AnalyticsDrawer({ city, open, onToggle }: AnalyticsDrawerProps) {
  const topLanguages = city.languageBreakdown.slice(0, 7);

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-20 left-3 md:left-4 bottom-20 md:bottom-24 max-w-[calc(100vw-1.5rem)] md:w-96"
    >
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold glass-panel cursor-pointer touch-target"
        aria-expanded={open}
      >
        <BarChart3 className="w-4 h-4 text-[var(--accent-primary)]" />
        City Analytics
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="mt-2 rounded-2xl p-4 glass-panel space-y-3" data-testid="analytics-drawer">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-xl tactile-surface">
              <div className="text-[10px] text-[var(--text-secondary)] uppercase">Longest Streak</div>
              <div className="font-mono-stat text-sm font-bold">
                {city.calendarPark.available ? `${city.stats.longestStreak}d` : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded-xl tactile-surface">
              <div className="text-[10px] text-[var(--text-secondary)] uppercase">Active Days</div>
              <div className="font-mono-stat text-sm font-bold">
                {city.calendarPark.available ? city.stats.activeDays : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded-xl tactile-surface">
              <div className="text-[10px] text-[var(--text-secondary)] uppercase">Languages</div>
              <div className="font-mono-stat text-sm font-bold">{city.stats.languagesCount}</div>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold mb-2">Primary Languages (by Repository Count)</div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topLanguages} layout="vertical" margin={{ left: 10, right: 12 }}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="language"
                    width={86}
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                  />
                  <Tooltip
                    formatter={(value) => [`${value} repos`, 'Repositories']}
                    contentStyle={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="repoCount" radius={[0, 6, 6, 0]}>
                    {topLanguages.map((entry) => (
                      <Cell key={entry.language} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {city.stats.aggregatedClustersCount > 0 && (
            <p className="text-[11px] text-[var(--text-secondary)]">
              Large profile mode active: {city.stats.representedRepositories} repositories represented
              across {city.stats.totalBuildings} structures ({city.stats.aggregatedClustersCount}{' '}
              district clusters).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
