import { Component, type ReactNode, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import type * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  disposeObject3D,
  QUALITY_PRESETS,
  resolveDayNightAtmosphere,
  type CameraViewMode,
  type CinematicTourType,
  type QualityPreset,
} from '@gitcity/renderer-3d';
import type {
  CalendarParkTile,
  CityBuilding,
  CityCustomization,
  CityDistrict,
  CityModel,
  DayNightPhase,
} from '@gitcity/shared-types';
import { getThemeById } from '@gitcity/theme-sdk';
import { type AnimationControlState, type CameraCommand, type ParkAnimationMode } from '../stores/cityStore.js';
import { CalendarPark3D } from './CalendarPark3D.js';
import { CameraRig } from './CameraRig.js';
import { CityBuildingsInstanced } from './CityBuildingsInstanced.js';
import { CityCanvas2DFallback } from './CityCanvas2DFallback.js';
import { EnvironmentAndWeather } from './EnvironmentAndWeather.js';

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

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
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
  const [webglSupported] = useState(() => detectWebGLSupport());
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

  const wrapperRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rootGroupRef = useRef<THREE.Group>(null);

  const theme = getThemeById(customization.themeId || city.themeId);
  const quality = QUALITY_PRESETS[qualityPreset];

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

  // Clean up GPU geometries/materials on unmount or city switch
  useEffect(() => {
    const group = rootGroupRef.current;
    return () => {
      if (group) disposeObject3D(group);
    };
  }, [city.seed, city.username]);

  useImperativeHandle(sceneRef, () => ({
    capturePngDataUrl: () => {
      if (!glCanvasRef.current) return null;
      return glCanvasRef.current.toDataURL('image/png');
    },
    getCanvasElement: () => glCanvasRef.current,
    exportGlbBlob: () =>
      new Promise<Blob>((resolve, reject) => {
        if (!rootGroupRef.current) {
          reject(new Error('3D scene is not initialized.'));
          return;
        }
        const exporter = new GLTFExporter();
        exporter.parse(
          rootGroupRef.current,
          (result) => {
            if (result instanceof ArrayBuffer) {
              resolve(new Blob([result], { type: 'model/gltf-binary' }));
            } else {
              resolve(new Blob([JSON.stringify(result)], { type: 'model/gltf+json' }));
            }
          },
          (err) => reject(err instanceof Error ? err : new Error('GLB export failed')),
          { binary: true },
        );
      }),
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

  const weather =
    customization.weather === 'theme_default'
      ? theme.environment.defaultWeather
      : customization.weather;

  const activeAnimations = !tabHidden && animationsEnabled && animationControls.master;

  const needsContinuousLoop =
    activeAnimations &&
    (cameraMode === 'cinematic' ||
      cameraMode === 'first_person' ||
      (quality.preset !== 'battery' &&
        (animationControls.vehicles ||
          animationControls.pedestrians ||
          (animationControls.parkAnimation && parkAnimationPlaying && parkAnimationMode !== 'static') ||
          (animationControls.environment && (quality.particlesEnabled && weather !== 'clear')))));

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
          shadows={quality.shadows && customization.shadowQuality !== 'off'}
          dpr={quality.dpr}
          frameloop={needsContinuousLoop ? 'always' : 'demand'}
          gl={{
            antialias: quality.antialias,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
            toneMappingExposure: 1.04,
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
              far={500}
            />
          ) : (
            <PerspectiveCamera makeDefault position={[45, 38, 45]} fov={42} near={0.5} far={550} />
          )}

          <CameraRig
            city={city}
            cameraMode={cameraMode}
            orthographic={orthographic}
            cameraCommand={cameraCommand}
            cinematicTourType={cinematicTourType}
            cinematicPlaying={cinematicPlaying}
            cinematicSpeed={cinematicSpeed}
            animationsEnabled={activeAnimations}
            onInterruptCinematic={onInterruptCinematic}
            onFpsSample={onFpsSample}
          />

          <group ref={rootGroupRef} name="gitcity-scene-root">
            <EnvironmentAndWeather
              city={city}
              theme={theme}
              customization={customization}
              quality={quality}
              atmosphere={atmosphere}
              animationsEnabled={activeAnimations}
              vehiclesEnabled={activeAnimations && animationControls.vehicles}
              pedestriansEnabled={activeAnimations && animationControls.pedestrians}
              environmentMotionEnabled={activeAnimations && animationControls.environment}
              animationSpeed={animationSpeed}
              onSelectDistrict={onSelectDistrict}
            />

            <CityBuildingsInstanced
              buildings={city.buildings}
              theme={theme}
              selectedBuildingId={selectedBuildingId}
              hoveredBuildingId={hoveredBuildingId}
              showLabels={customization.showLabels}
              showDecorations={customization.showDecorations}
              timelineCutoffIso={timelineCutoffIso}
              animationsEnabled={activeAnimations}
              buildingLightsEnabled={animationControls.buildingLights}
              windowGlowFactor={atmosphere.windowGlowFactor}
              onSelectBuilding={onSelectBuilding}
              onHoverBuilding={onHoverBuilding}
            />

            {customization.showCalendarPark && (
              <CalendarPark3D
                park={city.calendarPark}
                theme={theme}
                showLabels={customization.showLabels}
                showDecorations={customization.showDecorations}
                selectedDate={selectedCalendarDate}
                animationsEnabled={activeAnimations && animationControls.parkAnimation}
                parkAnimationMode={parkAnimationMode}
                parkAnimationPlaying={parkAnimationPlaying}
                parkAnimationSpeed={parkAnimationSpeed}
                windowGlowFactor={atmosphere.windowGlowFactor}
                onSelectTile={onSelectCalendarTile}
              />
            )}
          </group>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
