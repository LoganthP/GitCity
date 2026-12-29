import * as THREE from 'three';
import type { CityBuilding, CityCustomization } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';

export {
  applyZoomStep,
  buildCinematicTourWaypoints,
  clampOrbitTarget,
  computeCameraPresetPose,
  computeCitySceneBounds,
  computeFitDistance,
  computeOrthoFitZoom,
  computeSafeFocusPose,
  computeZoomLimits,
  CITY_CAMERA_FOV,
  easeFlight,
  flightDuration,
  sampleCameraFlight,
  type CameraPose,
  type CameraViewMode,
  type CameraZoomLimits,
  type CinematicTourType,
  type CitySceneBounds,
} from './camera.js';
export {
  DAY_NIGHT_PHASE_HOURS,
  lerpHexColor,
  resolveDayNightAtmosphere,
  type ResolvedAtmosphere,
} from './lighting.js';
export {
  loadSurfaceTextures,
  type SurfaceTextureName,
  type SurfaceTextures,
} from './textures.js';
export * from './cinematic.js';
export * from './urban/architecture.js';
export * from './urban/geometry-builder.js';
export * from './urban/ground-texture.js';
export * from './urban/layout.js';
export * from './urban/materials.js';
export * from './urban/math.js';
export * from './urban/props.js';

export type QualityPreset = 'battery' | 'low' | 'balanced' | 'high' | 'ultra';

export interface QualitySettings {
  preset: QualityPreset;
  label: string;
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  particlesEnabled: boolean;
  maxParticles: number;
  antialias: boolean;
  /** Camera distance beyond which balconies, fins and rooftop plant are culled. */
  lodDistance: number;
  /** 0..1 multiplier for trees, blocks and other scenery. */
  sceneryDensity: number;
  /** Model balconies, fins and rooftop equipment at all. */
  architecturalDetail: boolean;
  /** Planar water reflections, in pixels (0 = analytic sky reflection). */
  reflectionSize: number;
  /** 'lite' trades PBR, interiors and scans for Lambert shading on weak GPUs. */
  shading: 'lite' | 'full';
  /** 'none' keeps the renderer's own tone mapping. */
  postprocessing: 'none' | 'bloom' | 'full';
  streetTextureSize: number;
  /** Anisotropic filtering for the street plan: sharp lane lines at grazing angles. */
  anisotropy: number;
  vehicles: number;
  pedestrians: number;
  /** Shadow maps are refreshed every n-th frame. */
  shadowInterval: number;
}

export const QUALITY_PRESETS: Record<QualityPreset, QualitySettings> = {
  battery: {
    preset: 'battery',
    label: 'Battery Saver',
    dpr: [1, 1],
    shadows: false,
    shadowMapSize: 512,
    particlesEnabled: false,
    maxParticles: 0,
    antialias: false,
    lodDistance: 55,
    sceneryDensity: 0.4,
    architecturalDetail: false,
    reflectionSize: 0,
    shading: 'lite',
    postprocessing: 'none',
    streetTextureSize: 2048,
    anisotropy: 2,
    vehicles: 0,
    pedestrians: 0,
    shadowInterval: 4,
  },
  low: {
    preset: 'low',
    label: 'Low',
    dpr: [1, 1.25],
    shadows: false,
    shadowMapSize: 512,
    particlesEnabled: false,
    maxParticles: 0,
    antialias: true,
    lodDistance: 75,
    sceneryDensity: 0.45,
    architecturalDetail: false,
    reflectionSize: 0,
    shading: 'lite',
    postprocessing: 'none',
    streetTextureSize: 2048,
    anisotropy: 4,
    vehicles: 26,
    pedestrians: 0,
    shadowInterval: 4,
  },
  balanced: {
    preset: 'balanced',
    label: 'Balanced',
    dpr: [1, 1.5],
    shadows: true,
    shadowMapSize: 1024,
    particlesEnabled: true,
    maxParticles: 2200,
    antialias: true,
    lodDistance: 110,
    sceneryDensity: 0.8,
    architecturalDetail: true,
    reflectionSize: 0,
    shading: 'full',
    postprocessing: 'bloom',
    streetTextureSize: 4096,
    anisotropy: 8,
    vehicles: 60,
    pedestrians: 70,
    shadowInterval: 2,
  },
  high: {
    preset: 'high',
    label: 'High',
    dpr: [1, 2],
    shadows: true,
    shadowMapSize: 2048,
    particlesEnabled: true,
    maxParticles: 5000,
    antialias: true,
    lodDistance: 150,
    sceneryDensity: 1,
    architecturalDetail: true,
    reflectionSize: 768,
    shading: 'full',
    postprocessing: 'full',
    streetTextureSize: 4096,
    anisotropy: 8,
    vehicles: 100,
    pedestrians: 150,
    shadowInterval: 2,
  },
  ultra: {
    preset: 'ultra',
    label: 'Ultra',
    dpr: [1, 2],
    shadows: true,
    shadowMapSize: 4096,
    particlesEnabled: true,
    maxParticles: 9000,
    antialias: true,
    lodDistance: 220,
    sceneryDensity: 1.2,
    architecturalDetail: true,
    reflectionSize: 1280,
    shading: 'full',
    postprocessing: 'full',
    streetTextureSize: 4096,
    anisotropy: 16,
    vehicles: 150,
    pedestrians: 260,
    shadowInterval: 1,
  },
};

/**
 * Economy variant for machines without GPU acceleration, where every pixel is shaded on the CPU.
 * Presets above Low are an explicit choice and stay untouched.
 */
export function adaptQualityToSoftwareRendering(quality: QualitySettings): QualitySettings {
  if (quality.shading !== 'lite') return quality;
  return {
    ...quality,
    antialias: false,
    dpr: [0.6, 0.6],
    sceneryDensity: Math.min(quality.sceneryDensity, 0.25),
    vehicles: Math.min(quality.vehicles, 14),
    streetTextureSize: 2048,
    anisotropy: 1,
  };
}

export function isSoftwareRendererName(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);
}

export function recommendQualityPreset(isMobile: boolean, hardwareConcurrency = 4): QualityPreset {
  if (isMobile) return 'low';
  if (hardwareConcurrency <= 2) return 'low';
  if (hardwareConcurrency <= 6) return 'balanced';
  return 'high';
}

export function resolveEffectiveTimeOfDay(
  theme: ThemeManifest,
  customization: Pick<CityCustomization, 'timeOfDay'>,
): 'day' | 'sunset' | 'night' {
  if (customization.timeOfDay !== 'auto') {
    return customization.timeOfDay;
  }
  return theme.environment.defaultTimeOfDay;
}

export function computeBuildingInstanceTransform(
  building: CityBuilding,
  constructionProgress = 1,
  outMatrix = new THREE.Matrix4(),
): THREE.Matrix4 {
  const clampedProgress = Math.max(0.05, Math.min(1, constructionProgress));
  const effectiveHeight = building.height * clampedProgress;
  const position = new THREE.Vector3(
    building.position.x,
    effectiveHeight / 2,
    building.position.z,
  );
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(
    building.footprint.width,
    effectiveHeight,
    building.footprint.depth,
  );
  return outMatrix.compose(position, quaternion, scale);
}

/**
 * Recursively disposes geometries, materials, and textures under a Three.js Object3D
 * to prevent GPU memory leaks across city/theme transitions.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of materials) {
      const stdMat = mat as THREE.MeshStandardMaterial;
      stdMat.map?.dispose();
      stdMat.normalMap?.dispose();
      stdMat.roughnessMap?.dispose();
      stdMat.emissiveMap?.dispose();
      mat.dispose();
    }
  });
}
