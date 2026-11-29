import { useState } from 'react';
import { Award, CheckCircle2, GitCompare, Lock, Search, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { Achievement, CityModel } from '@gitcity/shared-types';
import { CityCanvas2DFallback } from '../scene/CityCanvas2DFallback.js';
import { fetchComparison } from '../services/api.js';
import { parseGitHubUsernameInput } from '../utils/githubInput.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface AchievementsPanelProps {
  achievements: Achievement[];
  onClose: () => void;
}

export function AchievementsPanel({ achievements, onClose }: AchievementsPanelProps) {
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-30 inset-x-3 bottom-20 md:inset-x-auto md:left-4 md:bottom-24 md:w-[28rem] max-h-[60vh] overflow-y-auto rounded-2xl p-4 glass-panel"
      data-testid="achievements-panel"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-base font-bold">GitCity Landmarks & Milestones</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {unlockedCount} of {achievements.length} unlocked · GitCity metrics (distinct from official GitHub badges)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl hover:bg-black/5 cursor-pointer touch-target"
          aria-label="Close achievements panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2.5">
        {achievements.map((ach) => (
          <div key={ach.id} className="p-3 rounded-xl tactile-surface space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                {ach.unlocked ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                )}
                <div>
                  <div className="text-sm font-semibold">{ach.title}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{ach.description}</div>
                </div>
              </div>
              <span className="font-mono-stat text-xs font-semibold shrink-0">
                {ach.currentValue !== null ? `${ach.currentValue}/${ach.targetValue}` : 'Unavailable'}
              </span>
            </div>

            <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${ach.progressPercent}%`,
                  backgroundColor: ach.unlocked ? 'var(--accent-primary)' : 'var(--accent-secondary)',
                }}
              />
            </div>

            <div className="flex flex-wrap justify-between gap-1 text-[10px] text-[var(--text-secondary)]">
              <span>Rule: {ach.unlockCondition}</span>
              <span>Scope: {ach.measurementPeriod}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ComparePanelProps {
  currentCity: CityModel;
  themeId: string;
  selectedYear: number | null;
  onClose: () => void;
}

export function ComparePanel({
  currentCity,
  themeId,
  selectedYear,
  onClose,
}: ComparePanelProps) {
  const [input, setInput] = useState('');
  const [targetUser, setTargetUser] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const comparisonQuery = useQuery({
    queryKey: ['compare', currentCity.username, targetUser, themeId, selectedYear],
    queryFn: ({ signal }) =>
      fetchComparison(currentCity.username, targetUser!, {
        themeId,
        year: selectedYear,
        signal,
      }),
    enabled: Boolean(targetUser) && !currentCity.isDemo,
  });

  const handleCompare = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubUsernameInput(input);
    if (!parsed.valid || !parsed.username) {
      setInputError(parsed.error);
      return;
    }
    setInputError(null);
    setTargetUser(parsed.username);
  };

  return (
    <div
      {...uiOverlayIsolationProps}
      className="fixed z-30 inset-x-3 bottom-20 md:inset-x-6 md:top-20 md:bottom-24 overflow-y-auto rounded-2xl p-5 glass-panel"
      data-testid="compare-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <GitCompare className="w-5 h-5 text-[var(--accent-primary)]" />
          <div>
            <h2 className="font-display text-lg font-bold">Side-by-Side City Comparison</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Compare @{currentCity.username} against another public GitHub profile using aligned metric definitions.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl hover:bg-black/5 cursor-pointer touch-target"
          aria-label="Close comparison"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {currentCity.isDemo ? (
        <div className="p-4 rounded-xl tactile-surface text-sm text-[var(--text-secondary)]">
          City comparison requires two real GitHub profiles. Search for any GitHub username first to compare cities.
        </div>
      ) : (
        <>
          <form onSubmit={handleCompare} className="flex flex-wrap gap-2 mb-4">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Enter second GitHub username (e.g. gaearon)"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm tactile-surface outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                aria-label="Second GitHub username for comparison"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[var(--accent-primary)] hover:opacity-95 cursor-pointer touch-target"
            >
              Compare Cities
            </button>
          </form>

          {inputError && <p className="text-xs text-red-600 mb-3">{inputError}</p>}

          {comparisonQuery.isLoading && (
            <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
              Generating side-by-side comparison for @{currentCity.username} and @{targetUser}…
            </div>
          )}

          {comparisonQuery.isError && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-300">
              {comparisonQuery.error instanceof Error
                ? comparisonQuery.error.message
                : 'Failed to compare profiles.'}
            </div>
          )}

          {comparisonQuery.data && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[comparisonQuery.data.data.left, comparisonQuery.data.data.right].map((city) => (
                  <div key={city.username} className="rounded-2xl overflow-hidden tactile-surface">
                    <div className="p-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={city.profile.avatarUrl}
                          alt={city.username}
                          className="w-8 h-8 rounded-full"
                        />
                        <div>
                          <div className="font-display font-bold text-sm">@{city.username}</div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {city.cityTitle} · Level {city.cityLevel}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-stat text-xs">
                        {city.stats.totalRepositories} repos
                      </span>
                    </div>
                    <div className="h-56">
                      <CityCanvas2DFallback city={city} themeId={themeId} compact />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl overflow-hidden tactile-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                      <th className="text-left p-3">Metric</th>
                      <th className="text-right p-3">@{comparisonQuery.data.data.left.username}</th>
                      <th className="text-right p-3">@{comparisonQuery.data.data.right.username}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparisonQuery.data.data.metricDefinitions.map((m) => (
                      <tr key={m.key} className="border-b border-[var(--border-subtle)] last:border-0">
                        <td className="p-3">
                          <div className="font-medium">{m.label}</div>
                          <div className="text-[11px] text-[var(--text-secondary)]">{m.note}</div>
                        </td>
                        <td className="p-3 text-right font-mono-stat font-semibold">
                          {m.leftValue !== null ? m.leftValue.toLocaleString() : 'Unavailable'}
                        </td>
                        <td className="p-3 text-right font-mono-stat font-semibold">
                          {m.rightValue !== null ? m.rightValue.toLocaleString() : 'Unavailable'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-[var(--text-secondary)]">
                {comparisonQuery.data.data.disclaimer}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
