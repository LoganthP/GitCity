import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { QualityPreset } from '@gitcity/renderer-3d';
import type { CityModel, TimelineResponse } from '@gitcity/shared-types';
import { CityCanvas2DFallback } from '../../scene/CityCanvas2DFallback.js';
import type { CitySceneHandle } from '../../scene/CityScene3D.js';
import { loadCityScene, useShaderWarmup, warmShaders } from '../../services/scenePreload.js';
import { useCityStore } from '../../stores/cityStore.js';
import { SceneProgress } from './LoadingStages.js';

type SceneComponent = Awaited<ReturnType<typeof loadCityScene>>['CityScene3D'];

interface SceneHostProps {
  city: CityModel;
  timeline: TimelineResponse | undefined;
  sceneRef: React.RefObject<CitySceneHandle | null>;
}

/**
 * Owns the 3D scene. It alone subscribes to camera, animation and lighting state, so those changes
 * (some arrive ten times a second) never re-render the panels, and panels never re-render the scene.
 *
 * Until the first 3D frame is on screen the 2D city stands in, and it stays clickable.
 */
export const SceneHost = memo(function SceneHost({ city, timeline, sceneRef }: SceneHostProps) {
  const s = useCityStore(
    useShallow((state) => ({
      customization: state.customization,
      selectedBuildingId: state.selectedBuilding?.id ?? null,
      hoveredBuildingId: state.hoveredBuildingId,
      selectedCalendarDate: state.selectedCalendarTile?.date ?? null,
      cameraMode: state.cameraMode,
      orthographic: state.orthographic,
      cameraCommand: state.cameraCommand,
      cinematicTourType: state.cinematicTourType,
      cinematicPlaying: state.cinematicPlaying,
      cinematicSpeed: state.cinematicSpeed,
      animationsEnabled: state.animationsEnabled && !state.reducedMotion,
      animationControls: state.animationControls,
      animationSpeed: state.animationSpeed,
      parkAnimationMode: state.parkAnimationMode,
      parkAnimationPlaying: state.parkAnimationPlaying,
      parkAnimationSpeed: state.parkAnimationSpeed,
      dayNightPhase: state.dayNightPhase,
      dayNightTimeHours: state.dayNightTimeHours,
      dayNightAutoCycle: state.dayNightAutoCycle,
      dayNightSpeed: state.dayNightSpeed,
      force2DFallback: state.force2DFallback,
      qualityPreset: state.qualityPreset,
      timelineMonthIndex: state.activeDock === 'timeline' ? state.timelineMonthIndex : null,
    })),
  );
  const actions = useCityStore.getState();
  const { qualityPreset, timelineMonthIndex, ...sceneProps } = s;

  const [Scene, setScene] = useState<SceneComponent | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [firstFrame, setFirstFrame] = useState(false);
  /** The 2D city is still fading out over the 3D one. */
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => setLeaving(false), 1100);
    return () => window.clearTimeout(id);
  }, [leaving]);

  // A preset is handed to the scene only once its shaders are compiled, so switching never freezes.
  const warmup = useShaderWarmup(qualityPreset);
  const [activePreset, setActivePreset] = useState<QualityPreset | null>(null);
  useEffect(() => warmShaders(qualityPreset), [qualityPreset]);
  useEffect(() => {
    if (warmup.ready) setActivePreset(qualityPreset);
  }, [warmup.ready, qualityPreset]);

  useEffect(() => {
    let live = true;
    loadCityScene(useCityStore.getState().qualityPreset).then(
      (m) => live && setScene(() => m.CityScene3D),
      () => live && setLoadFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  // Some presets need a differently configured canvas. Swapping it inside a mounted scene makes the
  // scene take the old canvas's shutdown for a GPU failure and stay in 2D, so give it a fresh start.
  const canvasKind = activePreset === 'low' || activePreset === 'battery' ? activePreset : 'composed';
  useEffect(() => setFirstFrame(false), [canvasKind]);

  const mountScene = Scene !== null && activePreset !== null;

  // The scene reports nothing when it first draws, so watch for its canvas and let two frames pass.
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mountScene || firstFrame) return;
    if (!hostRef.current?.querySelector('canvas, [data-testid="city-3d-canvas-wrapper"]')) {
      setFirstFrame(true); // No WebGL here: the scene has already switched to its own 2D view.
      return;
    }
    let raf = 0;
    let settled = 0;
    let started = 0;
    let last = 0;
    const poll = (now: number) => {
      // The first frames also upload every texture. Reveal the city once they come at a steady pace.
      if (sceneRef.current?.getCanvasElement()) {
        started ||= now;
        settled = last && now - last < 140 ? settled + 1 : 0;
        last = now;
      }
      if (settled > 3 || (started && now - started > 2500)) {
        performance.mark('gitcity:first-3d-frame');
        setLeaving(true);
        setFirstFrame(true);
      } else raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [mountScene, firstFrame, sceneRef]);

  const timelineCutoffIso = useMemo(() => {
    const frame = timelineMonthIndex === null ? undefined : timeline?.frames[timelineMonthIndex];
    return frame ? new Date(Date.UTC(frame.year, frame.month, 0, 23, 59, 59)).toISOString() : null;
  }, [timeline, timelineMonthIndex]);

  const standIn = !firstFrame && !sceneProps.force2DFallback;
  const showPlain2D = !mountScene && sceneProps.force2DFallback;
  const switchingPreset = firstFrame && !warmup.ready;

  return (
    <div ref={hostRef} className="absolute inset-0">
      {mountScene && (
        <Scene
          key={canvasKind}
          {...sceneProps}
          city={city}
          qualityPreset={activePreset}
          timelineCutoffIso={timelineCutoffIso}
          sceneRef={sceneRef}
          onSelectBuilding={actions.selectBuilding}
          onHoverBuilding={actions.setHoveredBuildingId}
          onSelectDistrict={actions.selectDistrict}
          onSelectCalendarTile={actions.selectCalendarTile}
          onInterruptCinematic={actions.interruptCinematic}
          onAdvanceDayNightHours={actions.setDayNightTimeHours}
          onFpsSample={actions.setMeasuredFps}
          onWebglLostChange={actions.setWebglLost}
        />
      )}
      {(standIn || showPlain2D || (leaving && !sceneProps.force2DFallback)) && (
        <div className="city-stand-in absolute inset-0 z-[2]" data-leaving={leaving}>
          <CityCanvas2DFallback
            rising
            city={city}
            themeId={sceneProps.customization.themeId}
            selectedBuildingId={sceneProps.selectedBuildingId}
            onSelectBuilding={actions.selectBuilding}
          />
        </div>
      )}
      {(standIn || switchingPreset) && (
        <SceneProgress warmup={warmup} preset={qualityPreset} switching={switchingPreset} failed={loadFailed} mounting={mountScene} />
      )}
    </div>
  );
});
