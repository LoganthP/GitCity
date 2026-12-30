import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, MotionConfig } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Camera,
  Clock,
  Compass,
  Download,
  Eye,
  GitCompare,
  Layers,
  Palette,
  type LucideIcon,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { CityDistrict } from '@gitcity/shared-types';
import { AnalyticsDrawer } from '../components/AnalyticsDrawer.js';
import { AnimationControlCenter } from '../components/AnimationControlCenter.js';
import { ContextualInspector } from '../components/ContextualInspector.js';
import { MiniMapOverlay } from '../components/MiniMapOverlay.js';
import { DistrictsPanel, TimelinePanel } from '../components/TimelineAndDistrictsPanels.js';
import { ControlDock, GLIDE, type SidePanel } from '../components/explorer/ControlDock.js';
import { ExplorerHeader } from '../components/explorer/ExplorerHeader.js';
import { HoverReadout } from '../components/explorer/HoverReadout.js';
import { FetchingScreen } from '../components/explorer/LoadingStages.js';
import { PanelSlot } from '../components/explorer/PanelSlot.js';
import { ProfileCard } from '../components/explorer/ProfileCard.js';
import { QualityPanel } from '../components/explorer/QualityPanel.js';
import { SmoothnessHint } from '../components/explorer/SmoothnessHint.js';
import { SceneHost } from '../components/explorer/SceneHost.js';
import { useUrlSync } from '../hooks/useUrlSync.js';
import type { CitySceneHandle } from '../scene/CityScene3D.js';
import {
  ApiRequestError,
  fetchAchievements,
  fetchCity,
  fetchDemoBundle,
  fetchTimeline,
} from '../services/api.js';
import { preloadScene } from '../services/scenePreload.js';
import { type DockSection, useCityStore } from '../stores/cityStore.js';
import { withTheme } from '../utils/cityData.js';
import { parseGitHubUsernameInput } from '../utils/githubInput.js';
import { uiOverlayIsolationProps } from '../utils/uiEvents.js';

// Opened on demand, so their code is fetched then.
const loadCompare = () => import('../components/CompareAndAchievementsPanels.js');
const loadStudio = () => import('../components/CustomizeAndExportPanels.js');
const AchievementsPanel = lazy(() => loadCompare().then((m) => ({ default: m.AchievementsPanel })));
const ComparePanel = lazy(() => loadCompare().then((m) => ({ default: m.ComparePanel })));
const CustomizationStudio = lazy(() => loadStudio().then((m) => ({ default: m.CustomizationStudio })));
const ExportPanel = lazy(() => loadStudio().then((m) => ({ default: m.ExportPanel })));

const MODULES: Array<{ id: DockSection | 'analytics'; label: string; icon: LucideIcon }> = [
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'districts', label: 'Districts', icon: Layers },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'timeline', label: 'Timeline', icon: Clock },
  { id: 'achievements', label: 'Milestones', icon: Award },
  { id: 'compare', label: 'Compare', icon: GitCompare },
  { id: 'customize', label: 'Customize', icon: Palette },
  { id: 'export', label: 'Export', icon: Download },
];

function ModuleBar() {
  const activeDock = useCityStore((s) => s.activeDock);
  const analyticsOpen = useCityStore((s) => s.analyticsOpen);
  const actions = useCityStore.getState();
  const active = analyticsOpen ? 'analytics' : activeDock;
  return (
    <motion.nav
      layoutScroll
      {...uiOverlayIsolationProps}
      aria-label="City explorer modules"
      className="no-scrollbar fixed bottom-2 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1rem)] overflow-x-auto flex items-center gap-0.5 p-1.5 rounded-2xl glass-panel"
    >
      {MODULES.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={active === id}
          onPointerEnter={() => {
            if (id === 'compare' || id === 'achievements') void loadCompare();
            if (id === 'customize' || id === 'export') void loadStudio();
          }}
          onClick={() => {
            if (id === 'analytics') actions.setAnalyticsOpen(!analyticsOpen);
            else actions.setActiveDock(active === id ? 'explore' : id);
          }}
          className={`relative flex items-center gap-2 px-3 h-11 rounded-xl text-[13px] font-bold whitespace-nowrap cursor-pointer max-sm:flex-col max-sm:gap-0.5 max-sm:justify-center max-sm:px-2.5 max-sm:text-[11px] ${
            active === id ? 'text-[var(--on-accent)]' : 'hover:bg-[var(--bg-hover)]'
          }`}
        >
          {active === id && (
            <motion.span layoutId="module" transition={GLIDE} className="absolute inset-0 rounded-xl bg-[var(--accent-primary)]" aria-hidden />
          )}
          <span className="dock-icon relative inline-flex">
            <Icon className="w-4 h-4 shrink-0" aria-hidden />
          </span>
          <span className="relative">{label}</span>
        </button>
      ))}
    </motion.nav>
  );
}

function Message({ title, children, tone, testId }: { title: string; children: React.ReactNode; tone: 'warn' | 'error'; testId?: string }) {
  return (
    <div className="w-full h-full flex items-center justify-center p-6" data-testid={testId}>
      <div className="max-w-md w-full p-6 rounded-3xl glass-panel space-y-3">
        <AlertTriangle className={`w-8 h-8 ${tone === 'warn' ? 'text-amber-600' : 'text-red-600'}`} aria-hidden />
        <h1 className="text-xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

const retry = (failureCount: number, err: Error) => {
  if (err instanceof ApiRequestError && [400, 404, 429].includes(err.status)) return false;
  return failureCount < 1;
};

export function CityExplorerPage({ isDemoMode = false }: { isDemoMode?: boolean }) {
  const { username: routeUsername = '' } = useParams<{ username: string }>();
  useUrlSync();

  const [refreshNonce, setRefreshNonce] = useState(0);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [sidePanel, setSidePanel] = useState<SidePanel>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CitySceneHandle | null>(null);

  const s = useCityStore(
    useShallow((state) => ({
      activeDock: state.activeDock,
      analyticsOpen: state.analyticsOpen,
      themeId: state.customization.themeId,
      spacing: state.customization.districtSpacing,
      selectedYear: state.selectedYear,
      uiHidden: state.uiHidden,
      minimapOpen: state.minimapOpen,
      building: state.selectedBuilding,
      district: state.selectedDistrict,
      calendarTile: state.selectedCalendarTile,
      animationPanelOpen: state.animationPanelOpen,
      reducedMotion: state.reducedMotion,
    })),
  );
  const actions = useCityStore.getState();

  // The scene's code and shaders load alongside the GitHub request instead of after it.
  useEffect(() => preloadScene(useCityStore.getState().qualityPreset), []);

  useEffect(() => {
    const store = useCityStore.getState();
    setRefreshNonce(0);
    store.clearSelections();
    const params = new URLSearchParams(window.location.search);
    if (params.get('gh_connected') === '1' || params.get('gh_error')) store.setActiveDock('export');
  }, [routeUsername, isDemoMode]);

  // "Reset workspace" closes the animation panel through the store.
  const changeSidePanel = useCallback((next: SidePanel) => {
    setSidePanel(next);
    useCityStore.getState().setAnimationPanelOpen(next === 'motion' || next === 'daynight');
  }, []);
  useEffect(() => {
    if (!s.animationPanelOpen) setSidePanel((p) => (p === 'quality' ? p : null));
  }, [s.animationPanelOpen]);

  // Picking something in the city takes over from an open settings panel.
  useEffect(() => {
    if (s.building || s.district || s.calendarTile) changeSidePanel(null);
  }, [s.building, s.district, s.calendarTile, changeSidePanel]);

  const user = useMemo(
    () =>
      isDemoMode
        ? { valid: true, username: 'demo-architect', error: null }
        : parseGitHubUsernameInput(routeUsername),
    [isDemoMode, routeUsername],
  );
  const live = !isDemoMode && user.valid && Boolean(user.username);

  // No theme in these keys: the theme does not change the city's data, so switching reuses it.
  const demoQuery = useQuery({
    queryKey: ['demo-city'],
    queryFn: ({ signal }) => fetchDemoBundle(useCityStore.getState().customization.themeId, signal),
    enabled: isDemoMode,
  });
  const cityQuery = useQuery({
    queryKey: ['city', user.username, s.selectedYear, s.spacing, refreshNonce],
    queryFn: ({ signal }) =>
      fetchCity(user.username!, {
        themeId: useCityStore.getState().customization.themeId,
        year: s.selectedYear,
        refresh: refreshNonce > 0,
        spacing: s.spacing,
        signal,
      }),
    enabled: live,
    // Keep the same person's city on screen while a year, spacing or refresh loads.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === user.username ? prev : undefined),
    // Keep an open city in step with GitHub while the tab is visible and on return to it.
    refetchInterval: 10 * 60 * 1000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry,
  });
  const timelineQuery = useQuery({
    queryKey: ['timeline', user.username, s.selectedYear],
    queryFn: ({ signal }) => fetchTimeline(user.username!, s.selectedYear, signal),
    enabled: live && s.activeDock === 'timeline',
    retry,
  });
  const achievementsQuery = useQuery({
    queryKey: ['achievements', user.username, s.selectedYear],
    queryFn: ({ signal }) => fetchAchievements(user.username!, s.selectedYear, signal),
    enabled: live && s.activeDock === 'achievements',
    retry,
  });

  const city = isDemoMode ? demoQuery.data?.data.city : cityQuery.data?.data;
  const meta = isDemoMode ? demoQuery.data?.meta : cityQuery.data?.meta;
  const timeline = isDemoMode ? demoQuery.data?.data.timeline : timelineQuery.data?.data;
  const achievements = isDemoMode ? demoQuery.data?.data.achievements : achievementsQuery.data?.data;
  const cityLoading = isDemoMode ? demoQuery.isLoading : cityQuery.isLoading;
  const cityError = isDemoMode ? demoQuery.error : cityQuery.error;

  const { analyticsOpen, activeDock, themeId, uiHidden } = s;
  // Exports carry the theme inside the file, so they get a copy with the current one.
  const themedCity = useMemo(
    () => (city && (activeDock === 'export' || activeDock === 'customize') ? withTheme(city, themeId) : undefined),
    [city, activeDock, themeId],
  );

  const closePanel = useCallback(() => useCityStore.getState().setActiveDock('explore'), []);
  const closeAnalytics = useCallback(() => useCityStore.getState().setAnalyticsOpen(false), []);
  const closeSidePanel = useCallback(() => changeSidePanel(null), [changeSidePanel]);
  const closeMinimap = useCallback(() => useCityStore.getState().setMinimapOpen(false), []);
  const returnToCity = useCallback(() => {
    const store = useCityStore.getState();
    store.clearSelections();
    store.fitCityToViewport();
  }, []);
  const browseDistrict = useCallback((d: CityDistrict) => {
    const store = useCityStore.getState();
    store.setActiveDock('districts');
    store.focusDistrict(d);
  }, []);
  const focusPark = useCallback(() => {
    if (!city) return;
    const { origin, width, depth } = city.calendarPark;
    useCityStore.getState().focusCalendarPark({ x: origin.x, z: origin.z, width, depth });
  }, [city]);
  const refresh = useCallback(() => setRefreshNonce((n) => n + 1), []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void containerRef.current?.requestFullscreen().catch(() => {});
  }, []);

  const takeSnapshot = () => {
    const dataUrl = sceneRef.current?.capturePngDataUrl();
    if (!dataUrl || !city) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `gitcity-${city.username}-${themeId}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const inspecting = Boolean(s.building || s.district || s.calendarTile);
  const panelOpen = activeDock !== 'explore' || analyticsOpen;

  return (
    <MotionConfig reducedMotion={s.reducedMotion ? 'always' : 'user'}>
    <div
      ref={containerRef}
      data-dock={dockExpanded ? 'open' : 'closed'}
      data-panel={analyticsOpen ? 'analytics' : activeDock}
      className="explorer relative w-screen h-dvh overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {!uiHidden && (
        <ExplorerHeader
          username={isDemoMode ? '' : routeUsername}
          isDemo={isDemoMode}
          years={city?.profile.contributionYears ?? NO_YEARS}
          fetching={cityQuery.isFetching}
          onRefresh={refresh}
        />
      )}

      {uiHidden && (
        <div
          {...uiOverlayIsolationProps}
          className="fixed top-3 right-3 z-40 flex items-center gap-1.5 p-1.5 rounded-2xl glass-panel"
          data-testid="restore-ui-bar"
        >
          <button type="button" onClick={takeSnapshot} aria-label="Capture PNG screenshot" className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl text-[13px] font-bold cursor-pointer hover:bg-[var(--bg-hover)]">
            <Camera className="w-4 h-4" aria-hidden /> Save image
          </button>
          <button type="button" onClick={() => actions.setUiHidden(false)} aria-label="Restore interface controls" className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl btn-primary text-[13px] cursor-pointer">
            <Eye className="w-4 h-4" aria-hidden /> Show interface
          </button>
        </div>
      )}

      <main className="w-full h-full">
        {!user.valid && !isDemoMode && (
          <Message title="That is not a GitHub username" tone="warn">
            <p className="text-sm text-[var(--text-secondary)]">{user.error}</p>
            <Link to="/" className="inline-block px-4 py-2.5 rounded-xl btn-primary text-sm">Search again</Link>
          </Message>
        )}

        {cityLoading && <FetchingScreen username={user.username} />}

        {cityError && !city && !cityLoading && (
          <Message title="Unable to load this city" tone="error" testId="city-error-state">
            <p className="text-sm text-[var(--text-secondary)]">
              {cityError instanceof Error ? cityError.message : 'The server returned an unexpected error.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void (isDemoMode ? demoQuery : cityQuery).refetch()} className="px-4 py-2.5 rounded-xl btn-primary text-[13px] cursor-pointer">
                Try again
              </button>
              {!isDemoMode && (
                <Link to="/demo" className="px-4 py-2.5 rounded-xl tactile-surface text-[13px] font-bold">
                  Open Demonstration Mode
                </Link>
              )}
            </div>
          </Message>
        )}

        {city && <SceneHost key={city.username} city={city} timeline={timeline} sceneRef={sceneRef} />}

        {city && !uiHidden && (
          <>
            <SmoothnessHint />
            <HoverReadout city={city} inspecting={sidePanel === null && activeDock !== 'compare'} />

            <div className="left-column">
              <ProfileCard city={city} meta={meta} compact={panelOpen} />

              <PanelSlot id={analyticsOpen ? 'analytics' : activeDock === 'explore' ? null : activeDock} side="left">
              {analyticsOpen && <AnalyticsDrawer city={city} onSelectDistrict={browseDistrict} onClose={closeAnalytics} />}
              {activeDock === 'districts' && (
                <DistrictsPanel
                  city={city}
                  onSelectDistrict={actions.focusDistrict}
                  onSelectBuilding={actions.focusBuilding}
                  onReturnToCity={returnToCity}
                  onClose={closePanel}
                />
              )}
              {activeDock === 'timeline' && (
                <TimelinePanel
                  timeline={timeline}
                  loading={timelineQuery.isLoading}
                  selectedYear={s.selectedYear}
                  onSelectYear={actions.setSelectedYear}
                  onClose={closePanel}
                />
              )}
              <Suspense
                fallback={
                  <div role="status" className="dock-panel rounded-2xl p-4 glass-panel text-sm text-[var(--text-secondary)]">
                    Opening…
                  </div>
                }
              >
                {activeDock === 'achievements' && (
                  <AchievementsPanel achievements={achievements ?? []} loading={achievementsQuery.isLoading} onClose={closePanel} />
                )}
                {activeDock === 'compare' && (
                  <ComparePanel currentCity={city} themeId={themeId} selectedYear={s.selectedYear} onClose={closePanel} />
                )}
                {activeDock === 'customize' && themedCity && <CustomizationStudio city={themedCity} onClose={closePanel} />}
                {activeDock === 'export' && themedCity && (
                  <ExportPanel
                    city={themedCity}
                    themeId={themeId}
                    selectedYear={s.selectedYear}
                    calendarLoading={!isDemoMode && cityQuery.isPlaceholderData}
                    sceneRef={sceneRef}
                    onClose={closePanel}
                  />
                )}
              </Suspense>
              </PanelSlot>
            </div>

            <div className="right-column" data-inspecting={inspecting || sidePanel !== null}>
              <PanelSlot id={sidePanel ?? (inspecting && activeDock !== 'compare' ? 'inspector' : null)} side="right">
              {sidePanel === 'quality' && <QualityPanel onClose={closeSidePanel} />}
              {(sidePanel === 'motion' || sidePanel === 'daynight') && (
                <AnimationControlCenter section={sidePanel} onClose={closeSidePanel} />
              )}
              {sidePanel === null && activeDock !== 'compare' && (
                <ContextualInspector
                  city={city}
                  building={s.building}
                  district={s.district}
                  calendarTile={s.calendarTile}
                  onClose={actions.clearSelections}
                  onFocusBuilding={actions.focusBuilding}
                  onFocusDistrict={actions.focusDistrict}
                  onBrowseDistrict={activeDock === 'districts' ? undefined : browseDistrict}
                  onReturnToOverview={returnToCity}
                />
              )}
              </PanelSlot>
              {s.minimapOpen && activeDock !== 'compare' && activeDock !== 'export' && (
                <MiniMapOverlay
                  city={city}
                  themeId={themeId}
                  selectedBuildingId={s.building?.id ?? null}
                  selectedDistrictId={s.district?.id ?? null}
                  onFocusDistrict={actions.focusDistrict}
                  onFocusPark={focusPark}
                  onFitCity={actions.fitCityToViewport}
                  onClose={closeMinimap}
                />
              )}
            </div>

            <ControlDock
              expanded={dockExpanded}
              onExpandedChange={setDockExpanded}
              panel={sidePanel}
              onPanelChange={changeSidePanel}
              onToggleFullscreen={toggleFullscreen}
            />
            <ModuleBar />
          </>
        )}
      </main>
    </div>
    </MotionConfig>
  );
}

const NO_YEARS: number[] = [];
