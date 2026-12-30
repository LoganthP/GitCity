import { memo } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ApiMeta, CityModel } from '@gitcity/shared-types';
import { useCityStore } from '../../stores/cityStore.js';
import { AnimatedNumber } from './AnimatedNumber.js';
import { uiOverlayIsolationProps } from '../../utils/uiEvents.js';

export const ProfileCard = memo(function ProfileCard({ city, meta, compact }: { city: CityModel; meta: ApiMeta | undefined; compact: boolean }) {
  const collapsed = useCityStore((s) => s.profileCollapsed);
  const setCollapsed = useCityStore((s) => s.setProfileCollapsed);
  const { stats, profile } = city;
  const figures: Array<[string, number | null]> = [
    ['Repositories', stats.totalRepositories],
    ['Stars', stats.totalStars],
    ['Contributions', stats.totalContributions],
  ];
  const open = !collapsed && !compact;

  return (
    <aside
      {...uiOverlayIsolationProps}
      aria-label="Profile"
      data-testid="floating-profile-card"
      className="w-72 max-w-full shrink-0 rounded-2xl p-2.5 glass-panel"
    >
      <div className="flex items-center gap-2.5">
        <img src={profile.avatarUrl} alt="" className="w-9 h-9 rounded-full shrink-0 bg-[var(--bg-hover)]" />
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-1.5 text-[15px] leading-tight font-bold">
            <span className="truncate">{profile.name || city.username}</span>
            {city.isDemo && <span className="px-1.5 py-0.5 rounded-[4px] text-[11px] leading-none font-bold bg-[var(--accent-gold)] text-black">DEMO</span>}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] truncate">@{city.username}</p>
        </div>
        {!compact && (
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="icon-btn"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand profile stats' : 'Collapse profile stats'}
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        )}
      </div>

      {open && (
        <>
          <dl className="grid grid-cols-3 mt-2.5 pt-2.5 border-t border-[var(--border-subtle)]">
            {figures.map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
                <dd className="text-xl leading-none font-bold font-mono-stat">{value === null ? 'n/a' : <AnimatedNumber value={value} />}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            {city.cityTitle}, level {city.cityLevel}. Updated {new Date(city.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {meta?.stale ? ' (older copy, GitHub is not answering)' : ''}.
          </p>
          {city.dataSource === 'github_rest_partial' && (
            <p className="mt-1.5 px-2 py-1 rounded-lg text-xs font-semibold bg-amber-500/20 text-amber-900 dark:text-amber-200">
              Commits and the calendar need a GitHub token on the server.
            </p>
          )}
        </>
      )}
    </aside>
  );
});
