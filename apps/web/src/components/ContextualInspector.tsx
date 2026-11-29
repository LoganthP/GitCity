import { Calendar, Crosshair, ExternalLink, FolderGit2, GitFork, Globe, Star, X } from 'lucide-react';
import { motion } from 'framer-motion';
import type { CalendarParkTile, CityBuilding, CityDistrict } from '@gitcity/shared-types';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

interface ContextualInspectorProps {
  building: CityBuilding | null;
  district: CityDistrict | null;
  calendarTile: CalendarParkTile | null;
  onClose: () => void;
  onFocusBuilding?: (b: CityBuilding) => void;
  onFocusDistrict?: (d: CityDistrict) => void;
  onReturnToOverview?: () => void;
}

export function ContextualInspector({
  building,
  district,
  calendarTile,
  onClose,
  onFocusBuilding,
  onFocusDistrict,
  onReturnToOverview,
}: ContextualInspectorProps) {
  if (!building && !district && !calendarTile) return null;

  return (
    <motion.aside
      {...uiOverlayIsolationProps}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.2 }}
      className="fixed z-30 bottom-20 left-3 right-3 md:bottom-auto md:top-20 md:left-auto md:right-4 md:w-88 max-h-[58vh] md:max-h-[calc(100vh-13rem)] overflow-y-auto rounded-2xl p-4 glass-panel"
      aria-label="Selection inspector"
      data-testid="contextual-inspector"
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
            {building
              ? building.isAggregatedCluster
                ? 'Repository Cluster'
                : 'Repository Building'
              : district
                ? 'Technology District'
                : 'Contribution Day'}
          </span>
          <h2 className="font-display text-lg font-bold truncate mt-0.5">
            {building
              ? building.name
              : district
                ? district.name
                : calendarTile?.date}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer touch-target flex items-center justify-center"
          aria-label="Close inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {building && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-1.5">
            <span className="px-2 py-0.5 rounded-full text-xs font-medium tactile-surface">
              {building.primaryLanguage ?? 'Unspecified'}
            </span>
            {building.isArchived && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300">
                Archived
              </span>
            )}
            {building.isFork && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-500/15 text-blue-700 dark:text-blue-300">
                Fork
              </span>
            )}
            {!building.activityDataAvailable && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-500/15 text-[var(--text-secondary)]">
                Commit History Unavailable
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {building.description || 'No repository description provided on GitHub.'}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl tactile-surface">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <Star className="w-3.5 h-3.5 text-amber-500" />
                Stars
              </div>
              <div className="font-mono-stat text-base font-semibold mt-0.5">
                {building.metrics.stars.toLocaleString()}
              </div>
            </div>
            <div className="p-2.5 rounded-xl tactile-surface">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <GitFork className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Forks
              </div>
              <div className="font-mono-stat text-base font-semibold mt-0.5">
                {building.metrics.forks.toLocaleString()}
              </div>
            </div>
            <div className="p-2.5 rounded-xl tactile-surface col-span-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5">
                  <FolderGit2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Commits (Default Branch)
                </span>
                <span className="uppercase text-[10px]">
                  {building.metrics.commitCountScope === 'default_branch_total'
                    ? 'Verified'
                    : 'Unavailable'}
                </span>
              </div>
              <div className="font-mono-stat text-base font-semibold mt-0.5">
                {building.metrics.commitCount !== null
                  ? building.metrics.commitCount.toLocaleString()
                  : 'Unavailable without GraphQL token'}
              </div>
            </div>
          </div>

          <div className="text-xs space-y-1 text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
            <div className="flex justify-between">
              <span>Created</span>
              <span className="font-mono-stat">
                {new Date(building.metrics.createdAt).toLocaleDateString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Last Updated</span>
              <span className="font-mono-stat">
                {new Date(building.metrics.updatedAt).toLocaleDateString()}
              </span>
            </div>
            {building.metrics.openIssuesCount !== null && (
              <div className="flex justify-between">
                <span>Open Issues</span>
                <span className="font-mono-stat">{building.metrics.openIssuesCount}</span>
              </div>
            )}
          </div>

          {(onFocusBuilding || onReturnToOverview) && (
            <div className="grid grid-cols-2 gap-2">
              {onFocusBuilding && (
                <button
                  type="button"
                  onClick={() => onFocusBuilding(building)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold tactile-surface hover:border-[var(--accent-primary)] cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Focus Building
                </button>
              )}
              {onReturnToOverview && (
                <button
                  type="button"
                  onClick={onReturnToOverview}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold tactile-surface hover:border-[var(--accent-primary)] cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                  City Overview
                </button>
              )}
            </div>
          )}

          <a
            href={building.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-white bg-[var(--accent-primary)] hover:opacity-95 transition-opacity touch-target"
          >
            View on GitHub
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {district && (
        <div className="space-y-3 text-sm">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {district.description}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl tactile-surface">
              <div className="text-[11px] text-[var(--text-secondary)]">Repositories</div>
              <div className="font-mono-stat text-base font-semibold">
                {district.representedReposCount}
              </div>
            </div>
            <div className="p-2.5 rounded-xl tactile-surface">
              <div className="text-[11px] text-[var(--text-secondary)]">District Stars</div>
              <div className="font-mono-stat text-base font-semibold">
                {district.totalStars.toLocaleString()}
              </div>
            </div>
          </div>
          {(onFocusDistrict || onReturnToOverview) && (
            <div className="grid grid-cols-2 gap-2">
              {onFocusDistrict && (
                <button
                  type="button"
                  onClick={() => onFocusDistrict(district)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold tactile-surface cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Focus District
                </button>
              )}
              {onReturnToOverview && (
                <button
                  type="button"
                  onClick={onReturnToOverview}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold tactile-surface cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                  City Overview
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {calendarTile && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Calendar className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Contribution Calendar Park Tile</span>
          </div>
          <div className="p-3 rounded-xl tactile-surface">
            <div className="text-xs text-[var(--text-secondary)]">Recorded Public Contributions</div>
            <div className="font-mono-stat text-2xl font-bold mt-1">
              {calendarTile.count.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-1">
              Includes commits, PRs, issues, and reviews recorded by GitHub on {calendarTile.date}.
            </div>
          </div>
        </div>
      )}
    </motion.aside>
  );
}
