import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  Box,
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Contrast,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  GitCompare,
  Layers,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  Palette,
  RefreshCw,
  RotateCcw,
  Scan,
  Search,
  Sparkles,
  Sun,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { QualityPreset } from '@gitcity/renderer-3d';
import { listThemes } from '@gitcity/theme-sdk';
import { AnalyticsDrawer } from '../components/AnalyticsDrawer.js';
import { AnimationControlCenter } from '../components/AnimationControlCenter.js';
import {
  AchievementsPanel,
  ComparePanel,
} from '../components/CompareAndAchievementsPanels.js';
import { ContextualInspector } from '../components/ContextualInspector.js';
import {
  CustomizationStudio,
  ExportPanel,
} from '../components/CustomizeAndExportPanels.js';
import { MiniMapOverlay } from '../components/MiniMapOverlay.js';
import {
  DistrictsPanel,
  TimelinePanel,
} from '../components/TimelineAndDistrictsPanels.js';
import { useUrlSync } from '../hooks/useUrlSync.js';
import { CityCanvas2DFallback } from '../scene/CityCanvas2DFallback.js';
import type { CitySceneHandle } from '../scene/CityScene3D.js';
import {
  ApiRequestError,
  fetchAchievements,
  fetchCity,
  fetchDemoBundle,
  fetchTimeline,
} from '../services/api.js';
import { type DockSection, useCityStore } from '../stores/cityStore.js';
import { parseGitHubUsernameInput } from '../utils/githubInput.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';
import { GITCITY_REPO_URL } from '../utils/repo.js';

const LazyCityScene3D = lazy(() =>
  import('../scene/CityScene3D.js').then((m) => ({ default: m.CityScene3D })),
);

const DOCK_ITEMS: Array<{ id: DockSection; label: string; icon: typeof Compass }> = [
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'timeline', label: 'Timeline', icon: Clock },
  { id: 'districts', label: 'Districts', icon: Layers },
  { id: 'achievements', label: 'Milestones', icon: Award },
  { id: 'compare', label: 'Compare', icon: GitCompare },
  { id: 'customize', label: 'Customize', icon: Palette },
  { id: 'export', label: 'Export', icon: Download },
];

export function CityExplorerPage({ isDemoMode = false }: { isDemoMode?: boolean }) {
  const { username: routeUsername = '' } = useParams<{ username: string }>();
  const navigate = useNavigate();
  useUrlSync();

  const [searchInput, setSearchInput] = useState(routeUsername);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [a11yMenuOpen, setA11yMenuOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CitySceneHandle | null>(null);
  const a11yMenuRef = useRef<HTMLDivElement>(null);

  const store = useCityStore();
  const themes = useMemo(() => listThemes(), []);

  useEffect(() => {
    setSearchInput(isDemoMode ? '' : routeUsername);
    setRefreshNonce(0);
    store.clearSelections();
    const params = new URLSearchParams(window.location.search);
    if (params.get('gh_connected') === '1' || params.get('gh_error')) {
      store.setActiveDock('export');
    }
  }, [routeUsername, isDemoMode]);

  // Live refresh cooldown countdown so button unlocks automatically after 30s
  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setCooldownSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  // Sync React fullscreen state with browser ESC / fullscreenchange events
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Close accessibility popover cleanly on click outside or Escape
  useEffect(() => {
    if (!a11yMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (a11yMenuRef.current && !a11yMenuRef.current.contains(e.target as Node)) {
        setA11yMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setA11yMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [a11yMenuOpen]);

  const parsedRouteUser = useMemo(
    () =>
      isDemoMode
        ? { valid: true, username: 'demo-architect', error: null }
        : parseGitHubUsernameInput(routeUsername),
    [isDemoMode, routeUsername],
  );

  const demoQuery = useQuery({
    queryKey: ['demo-city', store.customization.themeId],
    queryFn: ({ signal }) => fetchDemoBundle(store.customization.themeId, signal),
    enabled: isDemoMode,
    placeholderData: (prev) => prev,
  });

  const cityQuery = useQuery({
    queryKey: [
      'city',
      parsedRouteUser.username,
      store.customization.themeId,
      store.selectedYear,
      store.customization.districtSpacing,
      refreshNonce,
    ],
    queryFn: ({ signal }) =>
      fetchCity(parsedRouteUser.username!, {
        themeId: store.customization.themeId,
        year: store.selectedYear,
        refresh: refreshNonce > 0,
        spacing: store.customization.districtSpacing,
        signal,
      }),
    enabled: !isDemoMode && parsedRouteUser.valid && Boolean(parsedRouteUser.username),
    placeholderData: (prev) => prev,
    // Keep an open city in sync with GitHub: re-poll every 10 minutes while the tab is visible
    // and when the user returns to the tab (server-side cache TTL still applies).
    refetchInterval: 10 * 60 * 1000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: (failureCount, err) => {
      if (
        err instanceof ApiRequestError &&
        (err.status === 400 || err.status === 404 || err.status === 429)
      ) {
        return false;
      }
      return failureCount < 1;
    },
  });

  const timelineQuery = useQuery({
    queryKey: ['timeline', parsedRouteUser.username, store.selectedYear],
    queryFn: ({ signal }) =>
      fetchTimeline(parsedRouteUser.username!, store.selectedYear, signal),
    enabled:
      !isDemoMode &&
      parsedRouteUser.valid &&
      Boolean(parsedRouteUser.username) &&
      store.activeDock === 'timeline',
  });

  const achievementsQuery = useQuery({
    queryKey: ['achievements', parsedRouteUser.username, store.selectedYear],
    queryFn: ({ signal }) =>
      fetchAchievements(parsedRouteUser.username!, store.selectedYear, signal),
    enabled:
      !isDemoMode &&
      parsedRouteUser.valid &&
      Boolean(parsedRouteUser.username) &&
      store.activeDock === 'achievements',
  });

  const activeCity = isDemoMode ? demoQuery.data?.data.city : cityQuery.data?.data;
  const activeMeta = isDemoMode ? demoQuery.data?.meta : cityQuery.data?.meta;
  const activeTimeline = isDemoMode ? demoQuery.data?.data.timeline : timelineQuery.data?.data;
  const activeAchievements = isDemoMode
    ? demoQuery.data?.data.achievements ?? []
    : achievementsQuery.data?.data ?? [];

  const isLoading = isDemoMode ? demoQuery.isLoading : cityQuery.isLoading;
  const queryError = isDemoMode ? demoQuery.error : cityQuery.error;

  const timelineCutoffIso = useMemo(() => {
    if (store.activeDock !== 'timeline' || !activeTimeline) return null;
    const frame = activeTimeline.frames[store.timelineMonthIndex];
    if (!frame) return null;
    return new Date(Date.UTC(frame.year, frame.month, 0, 23, 59, 59)).toISOString();
  }, [store.activeDock, activeTimeline, store.timelineMonthIndex]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGitHubUsernameInput(searchInput);
    if (!parsed.valid || !parsed.username) {
      setSearchError(parsed.error);
      return;
    }
    setSearchError(null);
    navigate(`/city/${encodeURIComponent(parsed.username)}`);
  };

  const handleManualRefresh = () => {
    if (cooldownSecondsLeft > 0) return;
    setCooldownUntil(Date.now() + 30_000);
    setRefreshNonce((n) => n + 1);
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement && containerRef.current) {
      await containerRef.current.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const toggleDock = (id: DockSection) => {
    store.setActiveDock(store.activeDock === id && id !== 'explore' ? 'explore' : id);
  };

  const handleQuickScreenshot = () => {
    const dataUrl = sceneRef.current?.capturePngDataUrl();
    if (!dataUrl || !activeCity) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `gitcity-${activeCity.username}-${store.customization.themeId}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const leftPanelOpen = store.activeDock !== 'explore';

  return (
    <div
      ref={containerRef}
      className="relative w-screen h-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Top Navigation Bar (hidden only in screenshot/hide-UI mode) */}
      {!store.uiHidden && (
        <header
          {...uiOverlayIsolationProps}
          className="fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl glass-panel"
        >
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="flex items-center gap-2 font-display font-bold text-sm sm:text-base pr-1"
            >
              <span className="w-8 h-8 rounded-xl bg-[var(--accent-primary)] text-white flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </span>
              <span className="hidden sm:inline">GitCity</span>
            </Link>

            <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    if (searchError) setSearchError(null);
                  }}
                  placeholder="Search GitHub user…"
                  aria-label="Search GitHub username"
                  className="w-32 sm:w-48 md:w-52 pl-8 pr-2.5 py-1.5 rounded-xl text-xs tactile-surface outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent-primary)] text-white cursor-pointer"
              >
                Go
              </button>
            </form>
          </div>

          <div className="flex items-center gap-1.5">
            {activeCity && activeCity.profile.contributionYears.length > 0 && (
              <select
                aria-label="Contribution year"
                value={store.selectedYear ?? ''}
                onChange={(e) =>
                  store.setSelectedYear(e.target.value ? Number(e.target.value) : null)
                }
                className="px-2.5 py-1.5 rounded-xl text-xs font-mono-stat tactile-surface hidden md:block"
              >
                <option value="">Latest 12m</option>
                {activeCity.profile.contributionYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="City theme"
              value={store.customization.themeId}
              onChange={(e) => store.updateCustomization({ themeId: e.target.value })}
              className="px-2.5 py-1.5 rounded-xl text-xs tactile-surface max-w-[140px]"
            >
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            {!isDemoMode && (
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={cooldownSecondsLeft > 0}
                className="p-2 rounded-xl tactile-surface cursor-pointer disabled:opacity-45"
                aria-label="Refresh GitHub data"
                title={
                  cooldownSecondsLeft > 0
                    ? `Refresh available in ${cooldownSecondsLeft}s`
                    : 'Refresh GitHub data'
                }
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${cityQuery.isFetching ? 'animate-spin' : ''}`}
                />
              </button>
            )}

            <button
              type="button"
              onClick={() => store.setActiveDock('export')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent-secondary)] text-white cursor-pointer hidden sm:inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>

            <div className="relative" ref={a11yMenuRef}>
              <button
                type="button"
                onClick={() => setA11yMenuOpen((o) => !o)}
                className="p-2 rounded-xl tactile-surface cursor-pointer"
                aria-label="Appearance and accessibility settings"
                aria-expanded={a11yMenuOpen}
              >
                {store.uiThemeMode === 'dark' ? (
                  <Moon className="w-3.5 h-3.5" />
                ) : (
                  <Sun className="w-3.5 h-3.5" />
                )}
              </button>
              {a11yMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl p-3 glass-panel space-y-2.5 text-xs z-40">
                  <div className="font-semibold">UI, Performance & Accessibility</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['light', 'dark', 'system'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => store.setUiThemeMode(m)}
                        className={`py-1.5 rounded-lg capitalize cursor-pointer ${
                          store.uiThemeMode === m
                            ? 'bg-[var(--accent-primary)] text-white font-semibold'
                            : 'tactile-surface'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <Contrast className="w-3.5 h-3.5" /> High Contrast
                    </span>
                    <input
                      type="checkbox"
                      checked={store.highContrast}
                      onChange={(e) => store.setHighContrast(e.target.checked)}
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> Reduce Motion
                    </span>
                    <input
                      type="checkbox"
                      checked={store.reducedMotion}
                      onChange={(e) => store.setReducedMotion(e.target.checked)}
                    />
                  </label>
                  {store.measuredFps !== null && (
                    <div className="pt-1.5 border-t border-[var(--border-subtle)] text-[11px] flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Render: {store.measuredFps} FPS</span>
                      <span>Rec: {store.recommendedPreset}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      store.resetWorkspace();
                      setA11yMenuOpen(false);
                    }}
                    className="w-full py-1.5 rounded-lg tactile-surface font-medium cursor-pointer"
                  >
                    Reset Workspace
                  </button>
                </div>
              )}
            </div>

            <a
              href={GITCITY_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-xl tactile-surface hidden sm:inline-flex"
              aria-label="GitCity GitHub Repository"
            >
              <GitBranch className="w-3.5 h-3.5" />
            </a>
          </div>
        </header>
      )}

      {/* Restore UI Bar when Hide Interface Mode is Active */}
      {store.uiHidden && (
        <div
          {...uiOverlayIsolationProps}
          className="fixed top-3 right-3 z-40 flex items-center gap-1.5 p-1.5 rounded-2xl glass-panel"
          data-testid="restore-ui-bar"
        >
          <button
            type="button"
            onClick={handleQuickScreenshot}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl tactile-surface text-xs font-semibold cursor-pointer"
            aria-label="Capture PNG screenshot"
          >
            <Camera className="w-3.5 h-3.5" />
            Snapshot
          </button>
          <button
            type="button"
            onClick={() => store.setUiHidden(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold cursor-pointer"
            aria-label="Restore interface controls"
          >
            <Eye className="w-3.5 h-3.5" />
            Restore UI
          </button>
        </div>
      )}

      {searchError && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-medium shadow-lg">
          {searchError}
        </div>
      )}

      {/* Main Central Canvas Workspace */}
      <main className="w-full h-full">
        {!parsedRouteUser.valid && !isDemoMode && (
          <div className="w-full h-full flex items-center justify-center p-6">
            <div className="max-w-md w-full p-6 rounded-3xl tactile-surface text-center space-y-4">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <h1 className="font-display text-xl font-bold">Invalid GitHub Username</h1>
              <p className="text-sm text-[var(--text-secondary)]">{parsedRouteUser.error}</p>
              <Link
                to="/"
                className="inline-block px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold"
              >
                Back to Search
              </Link>
            </div>
          </div>
        )}

        {isLoading && (
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-3"
            data-testid="city-loading"
          >
            <div className="w-10 h-10 rounded-full border-3 border-[var(--accent-primary)] border-t-transparent animate-spin" />
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              Building GitCity skyline for @{parsedRouteUser.username}…
            </p>
          </div>
        )}

        {queryError && !isLoading && (
          <div
            className="w-full h-full flex items-center justify-center p-6"
            data-testid="city-error-state"
          >
            <div className="max-w-md w-full p-6 rounded-3xl tactile-surface text-center space-y-4">
              <AlertTriangle className="w-10 h-10 text-red-500 mx-auto" />
              <h1 className="font-display text-xl font-bold">Unable to Load GitHub City</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                {queryError instanceof Error ? queryError.message : 'An unexpected API error occurred.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => cityQuery.refetch()}
                  className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold cursor-pointer"
                >
                  Retry Request
                </button>
                <Link
                  to="/demo"
                  className="px-4 py-2 rounded-xl tactile-surface text-xs font-semibold"
                >
                  Open Demonstration Mode
                </Link>
              </div>
            </div>
          </div>
        )}

        {activeCity && !isLoading && (
          <>
            <Suspense
              fallback={
                <CityCanvas2DFallback
                  city={activeCity}
                  themeId={store.customization.themeId}
                  selectedBuildingId={store.selectedBuilding?.id}
                  onSelectBuilding={(b) => store.selectBuilding(b)}
                />
              }
            >
              <LazyCityScene3D
                city={activeCity}
                customization={store.customization}
                qualityPreset={store.qualityPreset}
                selectedBuildingId={store.selectedBuilding?.id ?? null}
                hoveredBuildingId={store.hoveredBuildingId}
                selectedCalendarDate={store.selectedCalendarTile?.date ?? null}
                cameraMode={store.cameraMode}
                orthographic={store.orthographic}
                cameraCommand={store.cameraCommand}
                cinematicTourType={store.cinematicTourType}
                cinematicPlaying={store.cinematicPlaying}
                cinematicSpeed={store.cinematicSpeed}
                animationsEnabled={store.animationsEnabled && !store.reducedMotion}
                animationControls={store.animationControls}
                animationSpeed={store.animationSpeed}
                parkAnimationMode={store.parkAnimationMode}
                parkAnimationPlaying={store.parkAnimationPlaying}
                parkAnimationSpeed={store.parkAnimationSpeed}
                dayNightPhase={store.dayNightPhase}
                dayNightTimeHours={store.dayNightTimeHours}
                dayNightAutoCycle={store.dayNightAutoCycle}
                dayNightSpeed={store.dayNightSpeed}
                timelineCutoffIso={timelineCutoffIso}
                force2DFallback={store.force2DFallback}
                sceneRef={sceneRef}
                onSelectBuilding={(b) => store.selectBuilding(b)}
                onHoverBuilding={store.setHoveredBuildingId}
                onSelectDistrict={(d) => store.selectDistrict(d)}
                onSelectCalendarTile={store.selectCalendarTile}
                onInterruptCinematic={store.interruptCinematic}
                onAdvanceDayNightHours={store.setDayNightTimeHours}
                onFpsSample={store.setMeasuredFps}
                onWebglLostChange={store.setWebglLost}
              />
            </Suspense>

            {!store.uiHidden && (
              <>
                {/* Floating Profile Card (collapsible so panels never overlap) */}
                <aside
                  {...uiOverlayIsolationProps}
                  className="fixed z-20 top-20 left-3 md:left-4 w-68 sm:w-76 rounded-2xl p-3 glass-panel space-y-2"
                  data-testid="floating-profile-card"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={activeCity.profile.avatarUrl}
                        alt={activeCity.username}
                        className="w-9 h-9 rounded-full border border-[var(--border-subtle)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h1 className="font-display font-bold text-sm truncate">
                            {activeCity.profile.name || activeCity.username}
                          </h1>
                          {activeCity.isDemo && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300">
                              DEMO
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate">
                          @{activeCity.username} · {activeCity.cityTitle} (Lvl {activeCity.cityLevel})
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => store.setProfileCollapsed(!store.profileCollapsed)}
                      className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
                      aria-label={store.profileCollapsed ? 'Expand profile stats' : 'Collapse profile stats'}
                    >
                      {store.profileCollapsed ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {!store.profileCollapsed && !leftPanelOpen && (
                    <>
                      <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                        <div className="p-1.5 rounded-xl tactile-surface">
                          <div className="text-[10px] text-[var(--text-secondary)]">Repos</div>
                          <div className="font-mono-stat font-bold">
                            {activeCity.stats.totalRepositories}
                          </div>
                        </div>
                        <div className="p-1.5 rounded-xl tactile-surface">
                          <div className="text-[10px] text-[var(--text-secondary)]">Stars</div>
                          <div className="font-mono-stat font-bold">
                            {activeCity.stats.totalStars.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-1.5 rounded-xl tactile-surface">
                          <div className="text-[10px] text-[var(--text-secondary)]">Contribs</div>
                          <div className="font-mono-stat font-bold">
                            {activeCity.stats.totalContributions !== null
                              ? activeCity.stats.totalContributions.toLocaleString()
                              : 'N/A'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[var(--text-secondary)]">
                        <span>
                          Updated {new Date(activeCity.fetchedAt).toLocaleTimeString()}
                          {activeMeta?.cached ? ' · Cached' : ''}
                          {activeMeta?.stale ? ' (Stale)' : ''}
                        </span>
                        {activeCity.dataSource === 'github_rest_partial' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                            Partial REST Data
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </aside>

                {/* Unified Camera & View Control Cluster */}
                <div
                  {...uiOverlayIsolationProps}
                  className="fixed z-20 right-3 md:right-4 bottom-20 md:bottom-24 w-[4.25rem] flex flex-col items-stretch gap-1 p-1.5 rounded-2xl glass-panel max-h-[70vh] overflow-y-auto"
                  aria-label="Camera and quality controls"
                >
                  <button
                    type="button"
                    onClick={() => store.triggerZoomStep(1)}
                    className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer"
                    aria-label="Zoom in"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.triggerZoomStep(-1)}
                    className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer"
                    aria-label="Zoom out"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={store.fitCityToViewport}
                    className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer"
                    aria-label="Fit entire city"
                    title="Fit City to Viewport"
                  >
                    <Scan className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={store.triggerCameraReset}
                    className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer"
                    aria-label="Reset camera"
                    title="Reset Camera"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <div className="h-px bg-[var(--border-subtle)] my-0.5" />

                  <button
                    type="button"
                    onClick={() => store.setCameraMode('isometric')}
                    className={`p-1.5 rounded-xl cursor-pointer ${
                      store.cameraMode === 'isometric' && !store.orthographic
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Isometric view"
                    title="Isometric View"
                  >
                    <Box className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setCameraMode('perspective')}
                    className={`p-1.5 rounded-xl cursor-pointer hidden sm:flex ${
                      store.cameraMode === 'perspective'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Perspective view"
                    title="Perspective Skyline View"
                  >
                    <Compass className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setCameraMode('topdown')}
                    className={`p-1.5 rounded-xl cursor-pointer ${
                      store.cameraMode === 'topdown'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Top-down map view"
                    title="Top-Down Map"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setOrthographic(!store.orthographic)}
                    className={`px-1.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                      store.orthographic
                        ? 'bg-[var(--accent-secondary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Toggle orthographic projection"
                    title={store.orthographic ? 'Switch to Perspective' : 'Switch to Orthographic'}
                  >
                    {store.orthographic ? 'ORTHO' : 'PERSP'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      store.setCameraMode(
                        store.cameraMode === 'cinematic' ? 'isometric' : 'cinematic',
                      )
                    }
                    className={`p-1.5 rounded-xl cursor-pointer hidden sm:flex ${
                      store.cameraMode === 'cinematic'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Cinematic flyover mode"
                    title="Cinematic Flyover"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      store.setCameraMode(
                        store.cameraMode === 'first_person' ? 'isometric' : 'first_person',
                      )
                    }
                    className={`p-1.5 rounded-xl cursor-pointer hidden sm:flex ${
                      store.cameraMode === 'first_person'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="First-person walk mode (WASD)"
                    title="First-Person Mode (WASD)"
                  >
                    <Navigation className="w-4 h-4" />
                  </button>

                  <div className="h-px bg-[var(--border-subtle)] my-0.5" />

                  <button
                    type="button"
                    onClick={() => store.setAnimationPanelOpen(!store.animationPanelOpen)}
                    className={`p-1.5 rounded-xl cursor-pointer ${
                      store.animationPanelOpen
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Animation and day-night controls"
                    title="Animations & Day/Night Cycle"
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setMinimapOpen(!store.minimapOpen)}
                    className={`p-1.5 rounded-xl cursor-pointer hidden lg:flex ${
                      store.minimapOpen
                        ? 'bg-[var(--accent-secondary)] text-white'
                        : 'hover:bg-black/5'
                    }`}
                    aria-label="Toggle city mini-map"
                    title="Toggle Mini-Map"
                  >
                    <MapIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer hidden sm:flex"
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    title="Fullscreen"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setUiHidden(true)}
                    className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer hidden sm:flex"
                    aria-label="Hide interface for screenshot mode"
                    title="Hide UI / Screenshot Mode"
                  >
                    <EyeOff className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setForce2DFallback(!store.force2DFallback)}
                    className={`px-1.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                      store.force2DFallback ? 'bg-[var(--accent-secondary)] text-white' : ''
                    }`}
                    title="Toggle 2D Fallback Renderer"
                    aria-label={store.force2DFallback ? 'Switch to 3D renderer' : 'Switch to 2D renderer'}
                  >
                    {store.force2DFallback ? '3D' : '2D'}
                  </button>
                  <select
                    aria-label="Rendering quality preset"
                    value={store.qualityPreset}
                    onChange={(e) => store.setQualityPreset(e.target.value as QualityPreset)}
                    className="w-full text-[10px] p-1 rounded-lg tactile-surface hidden sm:block"
                  >
                    <option value="battery">Battery</option>
                    <option value="low">Low</option>
                    <option value="balanced">Balanced</option>
                    <option value="high">High</option>
                    <option value="ultra">Ultra</option>
                  </select>
                </div>

                {/* Expandable Analytics Drawer (hidden when a left dock panel is open to prevent overlap) */}
                {!leftPanelOpen && (
                  <AnalyticsDrawer
                    city={activeCity}
                    open={store.analyticsOpen}
                    onToggle={() => store.setAnalyticsOpen(!store.analyticsOpen)}
                  />
                )}

                {/* Mini-Map Overlay */}
                {store.minimapOpen && !store.selectedBuilding && !store.selectedDistrict && !store.selectedCalendarTile && (
                  <MiniMapOverlay
                    city={activeCity}
                    themeId={store.customization.themeId}
                    selectedBuildingId={null}
                    onFocusDistrict={(d) => store.focusDistrict(d)}
                    onFocusPark={() =>
                      store.focusCalendarPark({
                        x: activeCity.calendarPark.origin.x,
                        z: activeCity.calendarPark.origin.z,
                        width: activeCity.calendarPark.width,
                        depth: activeCity.calendarPark.depth,
                      })
                    }
                    onFitCity={store.fitCityToViewport}
                    onClose={() => store.setMinimapOpen(false)}
                  />
                )}

                {/* Animation & Day/Night Control Center */}
                {store.animationPanelOpen && (
                  <AnimationControlCenter onClose={() => store.setAnimationPanelOpen(false)} />
                )}

                {/* Contextual Inspector */}
                <ContextualInspector
                  building={store.selectedBuilding}
                  district={store.selectedDistrict}
                  calendarTile={store.selectedCalendarTile}
                  onClose={store.clearSelections}
                  onFocusBuilding={(b) => store.focusBuilding(b)}
                  onFocusDistrict={(d) => store.focusDistrict(d)}
                  onReturnToOverview={store.fitCityToViewport}
                />

                {/* Dock Module Panels */}
                {store.activeDock === 'timeline' && (
                  <TimelinePanel
                    timeline={activeTimeline}
                    selectedYear={store.selectedYear}
                    onSelectYear={(yr) => store.setSelectedYear(yr)}
                    onClose={() => store.setActiveDock('explore')}
                  />
                )}

                {store.activeDock === 'districts' && (
                  <DistrictsPanel
                    city={activeCity}
                    onSelectDistrict={(d) => store.focusDistrict(d)}
                    onSelectBuilding={(b) => store.focusBuilding(b)}
                    onClose={() => store.setActiveDock('explore')}
                  />
                )}

                {store.activeDock === 'achievements' && (
                  <AchievementsPanel
                    achievements={activeAchievements}
                    onClose={() => store.setActiveDock('explore')}
                  />
                )}

                {store.activeDock === 'compare' && (
                  <ComparePanel
                    currentCity={activeCity}
                    themeId={store.customization.themeId}
                    selectedYear={store.selectedYear}
                    onClose={() => store.setActiveDock('explore')}
                  />
                )}

                {store.activeDock === 'customize' && (
                  <CustomizationStudio
                    city={activeCity}
                    onClose={() => store.setActiveDock('explore')}
                  />
                )}

                {store.activeDock === 'export' && (
                  <ExportPanel
                    city={activeCity}
                    themeId={store.customization.themeId}
                    selectedYear={store.selectedYear}
                    calendarLoading={!isDemoMode && cityQuery.isPlaceholderData}
                    sceneRef={sceneRef}
                    onClose={() => store.setActiveDock('explore')}
                  />
                )}

                {/* Floating Bottom Navigation Dock */}
                <nav
                  {...uiOverlayIsolationProps}
                  aria-label="City explorer modules"
                  className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1.5rem)] overflow-x-auto flex items-center gap-1 p-1.5 rounded-2xl glass-panel"
                >
                  {DOCK_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = store.activeDock === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleDock(item.id)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all touch-target ${
                          active
                            ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                            : 'hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-primary)]'
                        }`}
                        aria-pressed={active}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
