import { Component, type ComponentType, lazy, type ReactNode, Suspense, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import type * as THREE from 'three';
import {
  adaptQualityToSoftwareRendering,
  CITY_CAMERA_FOV,
  disposeObject3D,
  isSoftwareRendererName,
  QUALITY_PRESETS,
  resolveDayNightAtmosphere,
  type CameraViewMode,
  type CinematicTourType,
  type QualityPreset,
  type QualitySettings,
  type ResolvedAtmosphere,
} from '@gitcity/renderer-3d';
import type {
  CalendarParkTile,
  CityBuilding,
  CityCustomization,
  CityDistrict,
  CityModel,
  DayNightPhase,
} from '@gitcity/shared-types';
import { getThemeById, type ThemeManifest } from '@gitcity/theme-sdk';
import { type AnimationControlState, type CameraCommand, type ParkAnimationMode } from '../stores/cityStore.js';
import { CalendarPark3D } from './CalendarPark3D.js';
import { CameraRig } from './CameraRig.js';
import { CityBuildingsInstanced } from './CityBuildingsInstanced.js';
import { CityCanvas2DFallback } from './CityCanvas2DFallback.js';
import { AdaptiveResolution, nativePixelRatio, type ResolutionState } from './AdaptiveResolution.js';
import { useCityWorld } from './cityWorld.js';
import { EnvironmentAndWeather } from './EnvironmentAndWeather.js';

// Presets without post-processing never download this chunk.
type PostEffectsComponent = ComponentType<{ quality: QualitySettings }>;
let readyPostEffects: PostEffectsComponent | null = null;
const LazyPostEffects = lazy(() => loadPostEffects());

/**
 * Await this before mounting the scene. A frame drawn before the effects arrive goes straight to the
 * screen, and every surface shader is then compiled a second time for the effects' own target.
 */
export async function loadPostEffects() {
  const m = await import('./PostEffects.js');
  readyPostEffects = m.default;
  return m;
}

export interface CitySceneHandle {
  capturePngDataUrl: () => string | null;
  getCanvasElement: () => HTMLCanvasElement | null;
  exportGlbBlob: () => Promise<Blob>;
}

interface CityScene3DProps {
  city: CityModel;
  customization: CityCustomization;
  qualityPreset: QualityPreset;
  selectedBuildingId: string | null;
  hoveredBuildingId: string | null;
  selectedCalendarDate: string | null;
  cameraMode: CameraViewMode;
  orthographic: boolean;
  cameraCommand: CameraCommand | null;
  cinematicTourType: CinematicTourType;
  cinematicPlaying: boolean;
  cinematicSpeed: number;
  animationsEnabled: boolean;
  animationControls: AnimationControlState;
  animationSpeed: number;
  parkAnimationMode: ParkAnimationMode;
  parkAnimationPlaying: boolean;
  parkAnimationSpeed: number;
  dayNightPhase: DayNightPhase;
  dayNightTimeHours: number;
  dayNightAutoCycle: boolean;
  dayNightSpeed: number;
  timelineCutoffIso?: string | null;
  force2DFallback: boolean;
  compact?: boolean;
  sceneRef?: React.Ref<CitySceneHandle>;
  onSelectBuilding: (b: CityBuilding) => void;
  onHoverBuilding: (id: string | null) => void;
  onSelectDistrict: (d: CityDistrict) => void;
  onSelectCalendarTile: (tile: CalendarParkTile) => void;
  onInterruptCinematic: () => void;
  onAdvanceDayNightHours: (hours: number) => void;
  onFpsSample?: (fps: number) => void;
  onWebglLostChange?: (lost: boolean) => void;
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function detectWebGL(): { supported: boolean; software: boolean } {
  if (typeof document === 'undefined') return { supported: false, software: false };
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { supported: false, software: false };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    // Browsers cap live contexts, so hand this probe back straight away.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, software: isSoftwareRendererName(name) };
  } catch {
    return { supported: false, software: false };
  }
}

export function CityScene3D({
  city,
  customization,
  qualityPreset,
  selectedBuildingId,
  hoveredBuildingId,
  selectedCalendarDate,
  cameraMode,
  orthographic,
  cameraCommand,
  cinematicTourType,
  cinematicPlaying,
  cinematicSpeed,
  animationsEnabled,
  animationControls,
  animationSpeed,
  parkAnimationMode,
  parkAnimationPlaying,
  parkAnimationSpeed,
  dayNightPhase,
  dayNightTimeHours,
  dayNightAutoCycle,
  dayNightSpeed,
  timelineCutoffIso,
  force2DFallback,
  compact = false,
  sceneRef,
  onSelectBuilding,
  onHoverBuilding,
  onSelectDistrict,
  onSelectCalendarTile,
  onInterruptCinematic,
  onAdvanceDayNightHours,
  onFpsSample,
  onWebglLostChange,
}: CityScene3DProps) {
  const [{ supported: webglSupported, software }] = useState(detectWebGL);
  const [contextLost, setContextLost] = useState(false);
  // R3F force-loses the WebGL context when the <Canvas> unmounts (e.g. switching to the 2D
  // renderer). That intentional loss must not be mistaken for a GPU failure, otherwise the
  // scene gets stuck in the 2D fallback forever.
  const canvasIntentionallyActiveRef = useRef(true);
  canvasIntentionallyActiveRef.current = !force2DFallback;
  useLayoutEffect(
    () => () => {
      canvasIntentionallyActiveRef.current = false;
    },
    [],
  );
  const [tabHidden, setTabHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [viewportSize, setViewportSize] = useState({ width: 1280, height: 800 });

  // Kept here because the canvas resets its pixel ratio to this prop on every re-render. Starting a
  // step below full sharpness keeps the opening shot fluid; faster machines climb back in seconds.
  const [resolution] = useState<ResolutionState>(() => ({ scale: 0.8, ceiling: 1 }));
  const pixelRatio = useRef<number | null>(null);
  const [keepPixelRatio] = useState(() => (dpr: number) => {
    pixelRatio.current = dpr;
  });

  const wrapperRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rootGroupRef = useRef<THREE.Group>(null);

  const theme = getThemeById(customization.themeId || city.themeId);
  const quality = useMemo(
    () => (software ? adaptQualityToSoftwareRendering(QUALITY_PRESETS[qualityPreset]) : QUALITY_PRESETS[qualityPreset]),
    [software, qualityPreset],
  );

  // Explicitly returning to 3D gives WebGL a fresh chance after a previous context loss.
  useEffect(() => {
    if (!force2DFallback) {
      setContextLost(false);
    }
  }, [force2DFallback]);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Reliable ResizeObserver tracking canvas container dimensions
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto day/night progression timer
  useEffect(() => {
    if (!dayNightAutoCycle || tabHidden || !animationsEnabled) return;
    const id = window.setInterval(() => {
      onAdvanceDayNightHours((dayNightTimeHours + 0.12 * dayNightSpeed) % 24);
    }, 100);
    return () => window.clearInterval(id);
  }, [dayNightAutoCycle, tabHidden, animationsEnabled, dayNightTimeHours, dayNightSpeed, onAdvanceDayNightHours]);

  // Components free their own buffers when a city or theme changes; this sweeps the rest on unmount
  useEffect(() => {
    const group = rootGroupRef.current;
    return () => {
      if (group) disposeObject3D(group);
    };
  }, []);

  useImperativeHandle(sceneRef, () => ({
    capturePngDataUrl: () => {
      if (!glCanvasRef.current) return null;
      return glCanvasRef.current.toDataURL('image/png');
    },
    getCanvasElement: () => glCanvasRef.current,
    exportGlbBlob: async () => {
      if (!rootGroupRef.current) throw new Error('3D scene is not initialized.');
      const { exportSceneToGlb } = await import('./glbExport.js');
      return exportSceneToGlb(rootGroupRef.current);
    },
  }));

  const atmosphere = useMemo(
    () =>
      resolveDayNightAtmosphere(
        theme,
        dayNightTimeHours,
        dayNightPhase,
        customization.timeOfDay,
        customization.skyColorOverride,
      ),
    [theme, dayNightTimeHours, dayNightPhase, customization.timeOfDay, customization.skyColorOverride],
  );

  const activeAnimations = !tabHidden && animationsEnabled && animationControls.master;

  const needsContinuousLoop =
    activeAnimations &&
    (cameraMode === 'cinematic' ||
      cameraMode === 'first_person' ||
      (quality.preset !== 'battery' &&
        (animationControls.vehicles ||
          animationControls.pedestrians ||
          (animationControls.parkAnimation && parkAnimationPlaying && parkAnimationMode !== 'static') ||
          animationControls.environment)));

  const fallbackNode = (
    <CityCanvas2DFallback
      city={city}
      themeId={theme.id}
      selectedBuildingId={selectedBuildingId}
      onSelectBuilding={onSelectBuilding}
      compact={compact}
      reasonLabel={
        contextLost
          ? 'WebGL context lost — displaying 2D fallback'
          : !webglSupported
            ? 'WebGL unavailable — displaying interactive 2D city'
            : undefined
      }
    />
  );

  if (force2DFallback || !webglSupported || contextLost) {
    return fallbackNode;
  }

  return (
    <WebGLErrorBoundary fallback={fallbackNode}>
      <div
        ref={wrapperRef}
        className="w-full h-full relative"
        data-testid="city-3d-canvas-wrapper"
      >
        <Canvas
          // Antialiasing is fixed at context creation, so presets that change it need a new canvas.
          key={quality.postprocessing === 'none' ? `direct-${quality.antialias}` : 'composed'}
          shadows={quality.shadows && customization.shadowQuality !== 'off' ? 'percentage' : false}
          dpr={pixelRatio.current ?? nativePixelRatio(quality.dpr) * resolution.scale}
          frameloop={needsContinuousLoop ? 'always' : 'demand'}
          gl={{
            antialias: quality.antialias && quality.postprocessing === 'none',
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
          }}
          onCreated={({ gl }) => {
            glCanvasRef.current = gl.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              if (!canvasIntentionallyActiveRef.current) return;
              setContextLost(true);
              onWebglLostChange?.(true);
            };
            const onRestored = () => {
              setContextLost(false);
              onWebglLostChange?.(false);
            };
            gl.domElement.addEventListener('webglcontextlost', onLost);
            gl.domElement.addEventListener('webglcontextrestored', onRestored);
          }}
        >
          {orthographic ? (
            <OrthographicCamera
              makeDefault
              position={[0, 75, 0]}
              zoom={9}
              left={-viewportSize.width / 2}
              right={viewportSize.width / 2}
              top={viewportSize.height / 2}
              bottom={-viewportSize.height / 2}
              near={0.1}
              far={900}
            />
          ) : (
            <PerspectiveCamera makeDefault position={[45, 38, 45]} fov={CITY_CAMERA_FOV} near={0.4} far={900} />
          )}

          <CityWorldScene
            city={city}
            theme={theme}
            customization={customization}
            quality={quality}
            atmosphere={atmosphere}
            rootRef={rootGroupRef}
            continuous={needsContinuousLoop}
            resolution={resolution}
            onPixelRatio={keepPixelRatio}
            activeAnimations={activeAnimations}
            selectedBuildingId={selectedBuildingId}
            hoveredBuildingId={hoveredBuildingId}
            selectedCalendarDate={selectedCalendarDate}
            cameraMode={cameraMode}
            orthographic={orthographic}
            cameraCommand={cameraCommand}
            cinematicTourType={cinematicTourType}
            cinematicPlaying={cinematicPlaying}
            cinematicSpeed={cinematicSpeed}
            animationControls={animationControls}
            animationSpeed={animationSpeed}
            parkAnimationMode={parkAnimationMode}
            parkAnimationPlaying={parkAnimationPlaying}
            parkAnimationSpeed={parkAnimationSpeed}
            timelineCutoffIso={timelineCutoffIso}
            onSelectBuilding={onSelectBuilding}
            onHoverBuilding={onHoverBuilding}
            onSelectDistrict={onSelectDistrict}
            onSelectCalendarTile={onSelectCalendarTile}
            onInterruptCinematic={onInterruptCinematic}
            onFpsSample={onFpsSample}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}

interface CityWorldSceneProps
  extends Pick<
    CityScene3DProps,
    | 'city'
    | 'customization'
    | 'selectedBuildingId'
    | 'hoveredBuildingId'
    | 'selectedCalendarDate'
    | 'cameraMode'
    | 'orthographic'
    | 'cameraCommand'
    | 'cinematicTourType'
    | 'cinematicPlaying'
    | 'cinematicSpeed'
    | 'animationControls'
    | 'animationSpeed'
    | 'parkAnimationMode'
    | 'parkAnimationPlaying'
    | 'parkAnimationSpeed'
    | 'timelineCutoffIso'
    | 'onSelectBuilding'
    | 'onHoverBuilding'
    | 'onSelectDistrict'
    | 'onSelectCalendarTile'
    | 'onInterruptCinematic'
    | 'onFpsSample'
  > {
  theme: ThemeManifest;
  quality: QualitySettings;
  atmosphere: ResolvedAtmosphere;
  rootRef: React.RefObject<THREE.Group | null>;
  continuous: boolean;
  resolution: ResolutionState;
  onPixelRatio: (dpr: number) => void;
  activeAnimations: boolean;
}

/** Scene contents. Lives inside <Canvas> so the shared world can be created with the renderer. */
function CityWorldScene({
  city,
  theme,
  customization,
  quality,
  atmosphere,
  rootRef,
  continuous,
  resolution,
  onPixelRatio,
  activeAnimations,
  animationControls,
  ...props
}: CityWorldSceneProps) {
  const PostEffects = readyPostEffects ?? LazyPostEffects;
  const world = useCityWorld(city, theme, customization, quality);
  // Map-style name plates belong to the aerial views; on foot they would hang in front of facades.
  const mapLabels = customization.showLabels && props.cameraMode !== 'first_person';
  const sceneCustomization = useMemo(
    () => (mapLabels === customization.showLabels ? customization : { ...customization, showLabels: mapLabels }),
    [customization, mapLabels],
  );
  return (
    <>
      <CameraRig
        city={city}
        layout={world.layout}
        cameraMode={props.cameraMode}
        orthographic={props.orthographic}
        cameraCommand={props.cameraCommand}
        cinematicTourType={props.cinematicTourType}
        cinematicPlaying={props.cinematicPlaying}
        cinematicSpeed={props.cinematicSpeed}
        animationsEnabled={activeAnimations}
        onInterruptCinematic={props.onInterruptCinematic}
        onFpsSample={props.onFpsSample}
      />

      <group ref={rootRef} name="gitcity-scene-root">
        <EnvironmentAndWeather
          city={city}
          world={world}
          theme={theme}
          customization={sceneCustomization}
          quality={quality}
          atmosphere={atmosphere}
          animationsEnabled={activeAnimations}
          vehiclesEnabled={activeAnimations && animationControls.vehicles}
          pedestriansEnabled={activeAnimations && animationControls.pedestrians}
          environmentMotionEnabled={activeAnimations && animationControls.environment}
          animationSpeed={props.animationSpeed}
          onSelectDistrict={props.onSelectDistrict}
        />

        <CityBuildingsInstanced
          buildings={city.buildings}
          world={world}
          theme={theme}
          quality={quality}
          styleOverride={customization.buildingStyleOverride}
          selectedBuildingId={props.selectedBuildingId}
          hoveredBuildingId={props.hoveredBuildingId}
          showLabels={customization.showLabels}
          showDecorations={customization.showDecorations}
          timelineCutoffIso={props.timelineCutoffIso}
          animationsEnabled={activeAnimations}
          buildingLightsEnabled={animationControls.buildingLights}
          onSelectBuilding={props.onSelectBuilding}
          onHoverBuilding={props.onHoverBuilding}
        />

        {customization.showCalendarPark && (
          <CalendarPark3D
            park={city.calendarPark}
            world={world}
            theme={theme}
            showLabels={mapLabels}
            showDecorations={customization.showDecorations}
            selectedDate={props.selectedCalendarDate}
            animationsEnabled={activeAnimations && animationControls.parkAnimation}
            parkAnimationMode={props.parkAnimationMode}
            parkAnimationPlaying={props.parkAnimationPlaying}
            parkAnimationSpeed={props.parkAnimationSpeed}
            windowGlowFactor={atmosphere.windowGlowFactor}
            onSelectTile={props.onSelectCalendarTile}
          />
        )}
      </group>

      {/* After the world, so it has the last word on each frame's shadow and reflection updates. */}
      <AdaptiveResolution range={quality.dpr} enabled={continuous} state={resolution} onPixelRatio={onPixelRatio} />

      {quality.postprocessing !== 'none' && (
        <Suspense fallback={null}>
          <PostEffects quality={quality} />
        </Suspense>
      )}
    </>
  );
}
