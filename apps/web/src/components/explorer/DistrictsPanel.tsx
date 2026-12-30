import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Layers, Search, X } from 'lucide-react';
import type { CityBuilding, CityDistrict, CityModel } from '@gitcity/shared-types';
import { useCityStore } from '../../stores/cityStore.js';
import {
  buildingsInDistrict,
  searchBuildings,
  sortBuildings,
  type RepoSort,
} from '../../utils/cityData.js';
import { uiOverlayIsolationProps } from '../../utils/uiEvents.js';
import { RepoList } from './RepoList.js';

interface DistrictsPanelProps {
  city: CityModel;
  onSelectDistrict: (district: CityDistrict) => void;
  onSelectBuilding: (building: CityBuilding) => void;
  onReturnToCity: () => void;
  onClose: () => void;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export const DistrictsPanel = memo(function DistrictsPanel({
  city,
  onSelectDistrict,
  onSelectBuilding,
  onReturnToCity,
  onClose,
}: DistrictsPanelProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RepoSort>('stars');
  const deferredQuery = useDeferredValue(query);
  const scrollRef = useRef<HTMLElement>(null);

  // The open district follows the city: a district sign or a building clicked in the scene counts.
  const selectedBuildingId = useCityStore((s) => s.selectedBuilding?.id ?? null);
  const focusedDistrictId = useCityStore((s) => s.selectedDistrict?.id ?? s.selectedBuilding?.districtId ?? null);
  const [openId, setOpenId] = useState<string | null>(focusedDistrictId);
  useEffect(() => {
    if (focusedDistrictId) setOpenId(focusedDistrictId);
  }, [focusedDistrictId]);
  const district = city.districts.find((d) => d.id === openId) ?? null;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [openId]);

  // Picked in the 3D view: bring its row into sight.
  useEffect(() => {
    if (!selectedBuildingId) return;
    const row = scrollRef.current?.querySelector('[aria-current="true"]');
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedBuildingId, openId]);

  const scope = useMemo(
    () => (district ? buildingsInDistrict(city, district.id) : city.buildings),
    [city, district],
  );
  const results = useMemo(
    () => sortBuildings(searchBuildings(scope, deferredQuery), sort),
    [scope, deferredQuery, sort],
  );
  const searching = deferredQuery.trim() !== '';
  const hasCommits = city.buildings.some((b) => b.metrics.commitCount !== null);

  const backToCity = () => {
    setOpenId(null);
    setQuery('');
    onReturnToCity();
  };

  const repoCount = scope.reduce((n, b) => n + (b.aggregatedRepoCount || 1), 0);
  const countText = searching
    ? `${plural(results.length, 'match', 'matches')} in ${plural(scope.length, 'repository', 'repositories')}`
    : repoCount === scope.length
      ? plural(scope.length, 'repository', 'repositories')
      : `${plural(repoCount, 'repository', 'repositories')} in ${plural(scope.length, 'building', 'buildings')}`;

  return (
    <section
      {...uiOverlayIsolationProps}
      ref={scrollRef}
      aria-label="Districts and repositories"
      data-testid="districts-panel"
      className="dock-panel panel-in rounded-2xl glass-panel"
    >
      <div className="sticky top-0 z-10 p-3 pb-2 rounded-t-2xl bg-[var(--bg-surface-glass)] border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 mb-2">
          {district ? (
            <button type="button" onClick={backToCity} className="icon-btn" aria-label="Back to all districts">
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <Layers className="w-5 h-5 mx-1.5 text-[var(--accent-primary)]" aria-hidden />
          )}
          <h2 className="flex-1 min-w-0 text-base font-bold truncate">{district ? district.name : 'Districts'}</h2>
          <button type="button" onClick={onClose} className="icon-btn" aria-label="Close districts panel">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={district ? `Search in ${district.name}` : 'Search every repository'}
            aria-label="Search repositories in city"
            className="w-full pl-9 pr-3 py-2 rounded-xl text-sm tactile-surface"
          />
        </div>
        <div className="flex items-center justify-between gap-2 mt-2 text-xs">
          <span role="status" data-testid="repo-count" className="font-semibold">
            {countText}
          </span>
          <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as RepoSort)}
              aria-label="Sort repositories"
              className="px-1.5 py-1 rounded-lg tactile-surface text-[var(--text-primary)] font-semibold"
            >
              <option value="stars">Most stars</option>
              <option value="updated">Recently updated</option>
              {hasCommits && <option value="commits">Most commits</option>}
              <option value="name">Name</option>
            </select>
          </label>
        </div>
      </div>

      <div className="p-2">
        {!district && !searching && (
          <ul aria-label="Districts" className="mb-2 pb-2 border-b border-[var(--border-subtle)]">
            {city.districts.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenId(d.id);
                    onSelectDistrict(d);
                  }}
                  data-district={d.id}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left cursor-pointer hover:bg-[var(--bg-hover)]"
                >
                  <span className="w-3.5 h-3.5 rounded-[4px] shrink-0" style={{ backgroundColor: d.accentColor }} aria-hidden />
                  <span className="flex-1 min-w-0 text-sm font-semibold truncate">{d.name}</span>
                  <span className="text-xs font-mono-stat text-[var(--text-secondary)] shrink-0">
                    {plural(d.representedReposCount, 'repo', 'repos')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {results.length > 0 ? (
          <RepoList
            buildings={results}
            selectedId={selectedBuildingId}
            onSelect={onSelectBuilding}
            scrollRef={scrollRef}
            label={district ? `Repositories in ${district.name}` : 'All repositories'}
          />
        ) : (
          <div className="px-3 py-6 text-center text-sm">
            <p className="font-semibold">
              {searching ? `Nothing matches “${deferredQuery.trim()}”` : 'This district has no public repositories.'}
            </p>
            {searching && (
              <div className="mt-3 flex justify-center gap-2">
                <button type="button" onClick={() => setQuery('')} className="px-3 py-2 rounded-xl tactile-surface text-xs font-bold cursor-pointer">
                  Clear search
                </button>
                {district && (
                  <button type="button" onClick={() => setOpenId(null)} className="px-3 py-2 rounded-xl btn-primary text-xs cursor-pointer">
                    Search the whole city
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
});
