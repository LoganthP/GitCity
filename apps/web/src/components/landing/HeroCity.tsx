import { useEffect, useMemo, useRef, useState } from 'react';
import type { CityModel } from '@gitcity/shared-types';
import type { CitySceneHandle } from '../../scene/CityScene3D.js';
import { loadCityScene, preloadScene, useShaderWarmup } from '../../services/scenePreload.js';
import { DEFAULT_CUSTOMIZATION, useCityStore } from '../../stores/cityStore.js';
import { heroFilm, heroPreview } from '../../utils/previews.js';
import { approach, mix, smooth, useFrameLoop, useMotionAllowed } from './motion.js';

type SceneComponent = Awaited<ReturnType<typeof loadCityScene>>['CityScene3D'];

const noop = () => {};
const CALM_ANIMATION = {
  master: true,
  vehicles: true,
  pedestrians: false,
  environment: true,
  buildingLights: true,
  parkAnimation: false,
};

/**
 * The demonstration city behind the landing page. It is a film of the real 3D scene, which plays
 * smoothly on any machine; "Take the controls" swaps in the scene itself to orbit and explore.
 */
interface HeroCityProps {
  themeId: string;
  live: boolean;
  /** 0 at the top of the page, 1 when the opening has played out. */
  progress: React.RefObject<number>;
  onDrawn: () => void;
}

export function HeroCity({ themeId, live, progress, onDrawn }: HeroCityProps) {
  const preset = useCityStore((s) => s.qualityPreset);
  const reducedMotion = useCityStore((s) => s.reducedMotion);
  const warmup = useShaderWarmup(preset);
  const [loaded, setLoaded] = useState<{ Scene: SceneComponent; city: CityModel } | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [inView, setInView] = useState(true);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CitySceneHandle | null>(null);

  // Leave the opening animation alone, then get the real city ready for whoever is about to visit.
  useEffect(() => {
    const id = window.setTimeout(() => preloadScene(preset), live ? 0 : 3800);
    return () => window.clearTimeout(id);
  }, [preset, live]);

  const goLive = live && warmup.ready;
  useEffect(() => {
    if (!goLive || loaded) return;
    let active = true;
    Promise.all([loadCityScene(preset), import('@gitcity/city-engine'), import('@gitcity/data-normalizer')])
      .then(([m, engine, data]) => {
        if (active) setLoaded({ Scene: m.CityScene3D, city: engine.generateCityModel(data.createDemoDataset(), {}) });
      })
      .catch(noop);
    return () => {
      active = false;
    };
  }, [goLive, loaded, preset]);

  useEffect(() => {
    if (!loaded) return;
    let raf = 0;
    let frames = 0;
    const poll = () => {
      if (sceneRef.current?.getCanvasElement()) frames += 1;
      if (frames > 12) {
        setDrawn(true);
        onDrawn();
      }
      else raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [loaded, onDrawn]);

  // Stop drawing once the city is scrolled away, and let the wheel scroll the page, not zoom.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)));
    observer.observe(host);
    const keepPageScroll = (e: WheelEvent) => e.stopPropagation();
    host.addEventListener('wheel', keepPageScroll, { capture: true });
    return () => {
      observer.disconnect();
      host.removeEventListener('wheel', keepPageScroll, { capture: true });
    };
  }, []);

  // Chosen once per theme, so resizing the window does not restart the film.
  const [film, still] = useMemo(() => [heroFilm(themeId), heroPreview(themeId)], [themeId]);
  const motion = useMotionAllowed();
  const video = useRef<HTMLVideoElement>(null);
  const playing = inView && motion && !drawn;
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (playing) void el.play().catch(noop);
    else el.pause();
  }, [playing, film]);

  // The picture leans against the pointer and moves closer as the page scrolls.
  const plate = useRef<HTMLDivElement>(null);
  const shown = useRef({ x: 0, y: 0, zoom: 0 });
  useFrameLoop((_now, dt, pointer) => {
    const s = shown.current;
    s.x = approach(s.x, live ? 0 : pointer.x, 4, dt);
    s.y = approach(s.y, live ? 0 : pointer.y, 4, dt);
    s.zoom = approach(s.zoom, live ? 0 : smooth(progress.current), 8, dt);
    if (plate.current) {
      plate.current.style.transform = `translate3d(${-s.x * 2.2}%, ${-s.y * 2.2}%, 0) scale(${mix(1.045, 1.34, s.zoom)})`;
    }
  }, inView && motion);

  const customization = useMemo(() => ({ ...DEFAULT_CUSTOMIZATION, themeId, showLabels: false }), [themeId]);

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 overflow-hidden bg-[var(--bg-surface-elevated)]"
      role="img"
      aria-label="A 3D city built from sample GitHub data"
    >
      {/* Wider than the page and pushed right, so the city centre clears the sign. */}
      <div ref={plate} className="absolute inset-y-0 left-0 w-full lg:w-[128%] origin-[55%_52%] will-change-transform">
        <img key={themeId} src={still} alt="" fetchPriority="high" className="absolute inset-0 w-full h-full object-cover swap-in" />
        {film && (
          <video
            ref={video}
            src={film}
            muted
            loop
            playsInline
            preload="auto"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        {loaded && live && (
          <div className={`absolute inset-0 map-fade ${drawn ? 'opacity-100' : 'opacity-0'}`} data-testid="hero-live-city">
            <loaded.Scene
              compact
              city={loaded.city}
              customization={customization}
              qualityPreset={preset}
              selectedBuildingId={null}
              hoveredBuildingId={null}
              selectedCalendarDate={null}
              cameraMode="isometric"
              orthographic={false}
              cameraCommand={null}
              cinematicTourType="overview"
              cinematicPlaying={false}
              cinematicSpeed={1}
              animationsEnabled={inView && !reducedMotion}
              animationControls={CALM_ANIMATION}
              animationSpeed={1}
              parkAnimationMode="static"
              parkAnimationPlaying={false}
              parkAnimationSpeed={1}
              dayNightPhase="auto"
              dayNightTimeHours={12}
              dayNightAutoCycle={false}
              dayNightSpeed={1}
              force2DFallback={false}
              sceneRef={sceneRef}
              onSelectBuilding={noop}
              onHoverBuilding={noop}
              onSelectDistrict={noop}
              onSelectCalendarTile={noop}
              onInterruptCinematic={noop}
              onAdvanceDayNightHours={noop}
            />
          </div>
        )}
      </div>
    </div>
  );
}
