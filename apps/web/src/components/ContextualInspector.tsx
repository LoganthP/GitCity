import { memo } from 'react';
import { ChevronRight, Crosshair, ExternalLink, Globe, X } from 'lucide-react';
import type { CalendarParkTile, CityBuilding, CityDistrict, CityModel } from '@gitcity/shared-types';
import { buildingsInDistrict, districtLanguages, formatDate, summariseDistricts } from '../utils/cityData.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface ContextualInspectorProps {
  city?: CityModel;
  building: CityBuilding | null;
  district: CityDistrict | null;
  calendarTile: CalendarParkTile | null;
  onClose: () => void;
  onFocusBuilding?: (b: CityBuilding) => void;
  onFocusDistrict?: (d: CityDistrict) => void;
  onBrowseDistrict?: (d: CityDistrict) => void;
  onReturnToOverview?: () => void;
}

function Fact({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-[var(--border-subtle)] last:border-0">
      <dt className="text-[var(--text-secondary)] shrink-0">{label}</dt>
      <dd className={`text-right font-mono-stat ${muted ? 'text-[var(--text-secondary)]' : 'font-semibold'}`}>{children}</dd>
    </div>
  );
}

function Tag({ children, tone = 'plain' }: { children: React.ReactNode; tone?: 'plain' | 'warn' }) {
  return (
    <span
      className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${
        tone === 'warn' ? 'bg-amber-500/20 text-amber-900 dark:text-amber-200' : 'bg-[var(--bg-hover)]'
      }`}
    >
      {children}
    </span>
  );
}

const actionClass =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold tactile-surface cursor-pointer hover:bg-[var(--bg-surface-elevated)]';

function count(value: number | null) {
  return value === null ? 'Not available' : value.toLocaleString();
}

function BuildingDetails({ building: b }: { building: CityBuilding }) {
  const m = b.metrics;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        <Tag>
          <span className="inline-block w-2 h-2 mr-1.5 rounded-full" style={{ backgroundColor: b.color }} aria-hidden />
          {b.primaryLanguage ?? 'No language reported'}
        </Tag>
        {b.isArchived && <Tag tone="warn">Archived</Tag>}
        {b.isFork && <Tag>Fork</Tag>}
        {!b.activityDataAvailable && <Tag tone="warn">Commit History Unavailable</Tag>}
      </div>

      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {b.description || 'This repository has no description on GitHub.'}
      </p>

      <section aria-label="GitHub activity">
        <h3 className="text-[13px] font-bold">On GitHub</h3>
        <dl className="text-[13px]">
          <Fact label="Stars">{m.stars.toLocaleString()}</Fact>
          <Fact label="Forks">{m.forks.toLocaleString()}</Fact>
          <Fact label="Commits" muted={m.commitCount === null}>
            {m.commitCount !== null ? m.commitCount.toLocaleString() : 'Unavailable without GraphQL token'}
          </Fact>
          <Fact label="Pull requests" muted={m.pullRequestsCount === null}>{count(m.pullRequestsCount)}</Fact>
          <Fact label="Open issues" muted={m.openIssuesCount === null}>{count(m.openIssuesCount)}</Fact>
          <Fact label="Created">{formatDate(m.createdAt)}</Fact>
          <Fact label="Updated">{formatDate(m.updatedAt)}</Fact>
          <Fact label="Last push" muted={!m.pushedAt}>{formatDate(m.pushedAt)}</Fact>
        </dl>
        {m.topics.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2" aria-label="Topics">
            {m.topics.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Building">
        <h3 className="text-[13px] font-bold">In the city</h3>
        <dl className="text-[13px]">
          <Fact label={m.commitCount !== null ? 'Height, from commits' : 'Height, default (no commit data)'}>
            {b.floors} floors
          </Fact>
          <Fact label="Rooftop beacon, from stars" muted={!b.hasStarMonument}>{b.hasStarMonument ? 'Yes' : 'None'}</Fact>
          <Fact label="Side blocks, from forks" muted={b.satelliteCount === 0}>{b.satelliteCount || 'None'}</Fact>
          <Fact label="Crane, from pull requests" muted={!b.hasConstructionActivity}>{b.hasConstructionActivity ? 'Yes' : 'None'}</Fact>
          <Fact label="Lit windows">{Math.round(b.illuminationLevel * 100)}%</Fact>
        </dl>
      </section>
    </>
  );
}

function DistrictDetails({ city, district }: { city: CityModel; district: CityDistrict }) {
  const summary = summariseDistricts(city).find((d) => d.district.id === district.id);
  const own = buildingsInDistrict(city, district.id);
  const languages = districtLanguages(own);
  return (
    <>
      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">{district.description}</p>
      <dl className="text-[13px]">
        <Fact label="Repositories">{district.representedReposCount.toLocaleString()}</Fact>
        {summary && <Fact label="Share of the city">{Math.round(summary.share * 100)}%</Fact>}
        <Fact label="Stars">{district.totalStars.toLocaleString()}</Fact>
        {summary && <Fact label="Forks">{summary.forks.toLocaleString()}</Fact>}
        {summary && <Fact label="Commits" muted={summary.commits === null}>{count(summary.commits)}</Fact>}
        <Fact label={languages.length === 1 ? 'Language' : 'Languages'}>
          {languages.slice(0, 4).map((l) => l.language).join(', ')}
          {languages.length > 4 ? ` and ${languages.length - 4} more` : ''}
        </Fact>
      </dl>
    </>
  );
}

export const ContextualInspector = memo(function ContextualInspector({
  city,
  building,
  district,
  calendarTile,
  onClose,
  onFocusBuilding,
  onFocusDistrict,
  onBrowseDistrict,
  onReturnToOverview,
}: ContextualInspectorProps) {
  if (!building && !district && !calendarTile) return null;
  const home = building && city?.districts.find((d) => d.id === building.districtId);

  return (
    <aside
      {...uiOverlayIsolationProps}
      className="dock-panel panel-in rounded-2xl glass-panel"
      aria-label="Selection inspector"
      data-testid="contextual-inspector"
    >
      <div className="sticky top-0 z-10 px-4 pt-3 pb-2 rounded-t-2xl bg-[var(--bg-surface-glass)] border-b border-[var(--border-subtle)]">
        <div className="flex items-start justify-between gap-2">
          <nav aria-label="Where you are" className="flex flex-wrap items-center gap-0.5 min-h-9 text-xs font-semibold text-[var(--text-secondary)]">
            <button type="button" onClick={onReturnToOverview} disabled={!onReturnToOverview} className="py-1 cursor-pointer enabled:hover:underline">
              City
            </button>
            {home && (
              <>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                <button type="button" onClick={() => onFocusDistrict?.(home)} className="py-1 cursor-pointer hover:underline">
                  {home.name}
                </button>
              </>
            )}
          </nav>
          <button type="button" onClick={onClose} className="icon-btn -mr-1.5" aria-label="Close inspector">
            <X className="w-4 h-4" />
          </button>
        </div>
        <h2 key={building?.id ?? district?.id ?? calendarTile?.date} className="swap-in text-lg leading-tight font-bold [overflow-wrap:anywhere]">
          {building ? building.name : district ? district.name : calendarTile && formatDate(calendarTile.date)}
        </h2>
      </div>

      <div key={building?.id ?? district?.id ?? calendarTile?.date} className="swap-in px-4 py-3 space-y-3.5">
        {building && <BuildingDetails building={building} />}
        {district && city && <DistrictDetails city={city} district={district} />}
        {calendarTile && (
          <div>
            <div className="text-3xl font-bold font-mono-stat">{calendarTile.count.toLocaleString()}</div>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {calendarTile.count === 1 ? 'contribution' : 'contributions'} that day: commits, pull requests, issues and reviews counted by GitHub.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {building && onFocusBuilding && (
            <button type="button" onClick={() => onFocusBuilding(building)} className={actionClass}>
              <Crosshair className="w-3.5 h-3.5" aria-hidden /> Fly to building
            </button>
          )}
          {district && onFocusDistrict && (
            <button type="button" onClick={() => onFocusDistrict(district)} className={actionClass}>
              <Crosshair className="w-3.5 h-3.5" aria-hidden /> Fly to district
            </button>
          )}
          {onReturnToOverview && (
            <button type="button" onClick={onReturnToOverview} className={actionClass}>
              <Globe className="w-3.5 h-3.5" aria-hidden /> Whole city
            </button>
          )}
        </div>

        {district && onBrowseDistrict && (
          <button type="button" onClick={() => onBrowseDistrict(district)} className="w-full px-3 py-2.5 rounded-xl text-[13px] btn-primary cursor-pointer">
            Browse {district.representedReposCount === 1 ? 'its repository' : `all ${district.representedReposCount} repositories`}
          </button>
        )}
        {building && (
          <a
            href={building.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-[13px] btn-primary"
          >
            View on GitHub <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
        )}
      </div>
    </aside>
  );
});
