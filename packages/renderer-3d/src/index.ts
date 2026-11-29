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
export { getBuildingFacadeTextures } from './textures.js';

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
  lodDistance: number;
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
  },
  balanced: {
    preset: 'balanced',
    label: 'Balanced',
    dpr: [1, 1.5],
    shadows: true,
    shadowMapSize: 1024,
    particlesEnabled: true,
    maxParticles: 160,
    antialias: true,
    lodDistance: 110,
  },
  high: {
    preset: 'high',
    label: 'High',
    dpr: [1, 2],
    shadows: true,
    shadowMapSize: 2048,
    particlesEnabled: true,
    maxParticles: 320,
    antialias: true,
    lodDistance: 150,
  },
  ultra: {
    preset: 'ultra',
    label: 'Ultra',
    dpr: [1, 2],
    shadows: true,
    shadowMapSize: 2048,
    particlesEnabled: true,
    maxParticles: 520,
    antialias: true,
    lodDistance: 220,
  },
};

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
