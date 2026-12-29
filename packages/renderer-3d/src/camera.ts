import * as THREE from 'three';
import type { CityModel } from '@gitcity/shared-types';

export type CameraViewMode =
  | 'isometric'
  | 'perspective'
  | 'topdown'
  | 'cinematic'
  | 'first_person';

export type CinematicTourType =
  | 'overview'
  | 'isometric_flyover'
  | 'district_tour'
  | 'park_tour'
  | 'spotlight'
  | 'monument_tour'
  | 'ground_level'
  | 'orbit_showcase';

export interface CitySceneBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  width: number;
  height: number;
  depth: number;
  center: { x: number; y: number; z: number };
  radius: number;
}

export interface CameraZoomLimits {
  minDistance: number;
  maxDistance: number;
  minOrthoZoom: number;
  maxOrthoZoom: number;
}

/** Slightly long lens: compresses the skyline and keeps verticals calm. */
export const CITY_CAMERA_FOV = 36;

export interface CameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  orthoZoom?: number;
}

/**
 * Calculates the true 3D bounding box (THREE.Box3) for the entire generated city,
 * including buildings, districts, energy towers, landmarks, and the Contribution Calendar Park.
 */
export function computeCitySceneBounds(city: CityModel): CitySceneBounds {
  const box = new THREE.Box3();

  box.expandByPoint(new THREE.Vector3(city.bounds.minX, 0, city.bounds.minZ));
  box.expandByPoint(new THREE.Vector3(city.bounds.maxX, 2, city.bounds.maxZ));

  for (const b of city.buildings) {
    const hw = b.footprint.width / 2 + 0.5;
    const hd = b.footprint.depth / 2 + 0.5;
    box.expandByPoint(new THREE.Vector3(b.position.x - hw, 0, b.position.z - hd));
    box.expandByPoint(new THREE.Vector3(b.position.x + hw, b.height + 2.5, b.position.z + hd));
  }

  for (const t of city.energyTowers) {
    box.expandByPoint(new THREE.Vector3(t.position.x - 1, 0, t.position.z - 1));
    box.expandByPoint(new THREE.Vector3(t.position.x + 1, t.height + 1.5, t.position.z + 1));
  }

  if (city.calendarPark.tiles.length > 0 || city.calendarPark.available) {
    const px = city.calendarPark.origin.x;
    const pz = city.calendarPark.origin.z;
    const pw = Math.max(24, city.calendarPark.width);
    const pd = Math.max(7, city.calendarPark.depth);
    box.expandByPoint(new THREE.Vector3(px - 2, 0, pz - 2));
    box.expandByPoint(new THREE.Vector3(px + pw + 2, 5, pz + pd + 2));
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);

  return {
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z,
    maxZ: box.max.z,
    width: Math.max(30, size.x),
    height: Math.max(10, size.y),
    depth: Math.max(30, size.z),
    center: {
      x: Math.round(center.x * 100) / 100,
      y: Math.round(Math.max(1.5, center.y * 0.35) * 100) / 100,
      z: Math.round(center.z * 100) / 100,
    },
    radius: Math.max(24, sphere.radius),
  };
}

export function computeZoomLimits(bounds: CitySceneBounds): CameraZoomLimits {
  const minDistance = Math.max(8, Math.min(18, bounds.radius * 0.14));
  const maxDistance = Math.max(165, bounds.radius * 4.2);
  return {
    minDistance,
    maxDistance,
    minOrthoZoom: 1.5,
    maxOrthoZoom: 60,
  };
}

export function computeFitDistance(
  bounds: CitySceneBounds,
  fovDeg = CITY_CAMERA_FOV,
  aspect = 1.6,
): number {
  const limits = computeZoomLimits(bounds);
  const vFovRad = (fovDeg * Math.PI) / 180;
  const safeAspect = Math.max(0.5, aspect);
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * safeAspect);
  const limitingHalfFov = Math.min(vFovRad / 2, hFovRad / 2);
  const rawDist = (bounds.radius * 1.12) / Math.max(0.18, Math.sin(limitingHalfFov));
  return Math.max(limits.minDistance * 2.2, Math.min(limits.maxDistance * 0.85, rawDist));
}

export function computeOrthoFitZoom(
  bounds: CitySceneBounds,
  viewportWidth: number,
  viewportHeight: number,
): number {
  const minDim = Math.max(240, Math.min(viewportWidth, viewportHeight));
  const worldSpan = Math.max(bounds.width, bounds.depth) * 1.18;
  const zoom = minDim / Math.max(32, worldSpan);
  return Math.max(2.0, Math.min(40, Math.round(zoom * 100) / 100));
}

export function computeCameraPresetPose(
  mode: CameraViewMode | 'overview',
  bounds: CitySceneBounds,
  viewportWidth = 1280,
  viewportHeight = 800,
): CameraPose {
  const aspect = Math.max(0.5, viewportWidth / Math.max(1, viewportHeight));
  const dist = computeFitDistance(bounds, CITY_CAMERA_FOV, aspect);
  const orthoZoom = computeOrthoFitZoom(bounds, viewportWidth, viewportHeight);
  const cx = bounds.center.x;
  const cy = Math.max(1.5, bounds.maxY * 0.16);
  const cz = bounds.center.z;

  if (mode === 'topdown') {
    return {
      // Tiny southward offset: settles north-up, matching the mini-map.
      position: { x: cx, y: Math.max(55, dist * 1.12), z: cz + 0.05 },
      target: { x: cx, y: 0, z: cz },
      orthoZoom,
    };
  }

  // Low skylines need a higher vantage point, tall ones read best from a lower angle.
  const slenderness = Math.min(1, bounds.maxY / Math.max(24, bounds.radius * 0.55));

  if (mode === 'perspective') {
    // Low waterfront approach: skyline against the sky.
    const dir = new THREE.Vector3(0.3, 0.17 + (1 - slenderness) * 0.06, 0.94).normalize();
    const reach = dist * 0.6;
    return {
      position: { x: cx + dir.x * reach, y: cy + dir.y * reach, z: cz + dir.z * reach },
      target: { x: cx - bounds.width * 0.03, y: Math.max(2.5, bounds.maxY * 0.26), z: cz - bounds.depth * 0.08 },
      orthoZoom,
    };
  }

  if (mode === 'first_person') {
    const startZ = Math.min(bounds.maxZ * 0.45, 22);
    return {
      position: { x: 0, y: 1.3, z: startZ },
      target: { x: 0, y: 1.6, z: startZ - 3 },
      orthoZoom,
    };
  }

  // Hero aerial: water in the foreground, repository towers mid-frame, hills and sky behind.
  const pitch = 0.315 + (1 - slenderness) * 0.13;
  const azimuth = 0.92;
  const reach = dist * (0.6 + (aspect < 1 ? 0.16 : 0));
  return {
    position: {
      x: cx + Math.cos(pitch) * Math.cos(azimuth) * reach,
      y: cy + Math.sin(pitch) * reach,
      z: cz + Math.cos(pitch) * Math.sin(azimuth) * reach,
    },
    target: { x: cx + bounds.width * 0.02, y: cy, z: cz - bounds.depth * 0.02 },
    orthoZoom,
  };
}

/**
 * Computes a safe, collision-free focus pose around a building, district, or park
 * without zooming excessively into geometry.
 */
export function computeSafeFocusPose(
  point: { x: number; y?: number; z: number },
  objectHeight: number,
  footprintRadius: number,
  bounds: CitySceneBounds,
  currentCameraPos?: { x: number; y: number; z: number },
): CameraPose {
  const limits = computeZoomLimits(bounds);
  const targetY = Math.max(1.2, objectHeight * 0.42);
  const safeDist = Math.max(
    Math.max(16, limits.minDistance * 1.35),
    Math.min(limits.maxDistance * 0.58, objectHeight * 1.95 + footprintRadius * 2.4 + 8),
  );

  // Preserve viewer azimuth while ensuring comfortable elevated pitch
  let dir = new THREE.Vector3(0.7, 0.55, 0.7).normalize();
  if (currentCameraPos) {
    const dx = currentCameraPos.x - point.x;
    const dz = currentCameraPos.z - point.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz > 0.5) {
      dir = new THREE.Vector3(dx / horiz, 0.44, dz / horiz).normalize();
    }
  }

  return {
    target: { x: point.x, y: targetY, z: point.z },
    position: {
      x: point.x + dir.x * safeDist,
      y: Math.max(objectHeight + 2.5, targetY + dir.y * safeDist),
      z: point.z + dir.z * safeDist,
    },
  };
}

/**
 * Applies a deterministic zoom step for either Perspective distance or Orthographic zoom,
 * always clamping cleanly to safe dynamic boundaries.
 */
export function applyZoomStep(params: {
  orthographic: boolean;
  cameraPosition: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  orthoZoom: number;
  stepDelta: number;
  limits: CameraZoomLimits;
}): { position: { x: number; y: number; z: number }; orthoZoom: number } {
  const { orthographic, cameraPosition, target, orthoZoom, stepDelta, limits } = params;
  const zoomingIn = stepDelta > 0;

  if (orthographic) {
    const factor = zoomingIn ? 1.25 : 0.8;
    const nextZoom = Math.max(
      limits.minOrthoZoom,
      Math.min(limits.maxOrthoZoom, orthoZoom * factor),
    );
    return { position: { ...cameraPosition }, orthoZoom: nextZoom };
  }

  const offset = new THREE.Vector3(
    cameraPosition.x - target.x,
    cameraPosition.y - target.y,
    cameraPosition.z - target.z,
  );
  const currentLen = Math.max(0.01, offset.length());
  const factor = zoomingIn ? 0.78 : 1.28;
  const nextLen = Math.max(limits.minDistance, Math.min(limits.maxDistance, currentLen * factor));
  offset.normalize().multiplyScalar(nextLen);

  return {
    position: {
      x: target.x + offset.x,
      y: target.y + offset.y,
      z: target.z + offset.z,
    },
    orthoZoom,
  };
}

export function clampOrbitTarget(
  target: { x: number; y: number; z: number },
  bounds: CitySceneBounds,
): { x: number; y: number; z: number } {
  const pad = 20;
  return {
    x: Math.max(bounds.minX - pad, Math.min(bounds.maxX + pad, target.x)),
    y: Math.max(0, Math.min(Math.max(18, bounds.maxY * 0.85), target.y)),
    z: Math.max(bounds.minZ - pad, Math.min(bounds.maxZ + pad, target.z)),
  };
}

/**
 * Generates safe, non-intersecting 3D tour waypoints and look-at targets
 * using Catmull-Rom curves tailored to the selected tour mode.
 */
export function buildCinematicTourWaypoints(
  tourType: CinematicTourType,
  city: CityModel,
  bounds: CitySceneBounds,
): { positions: THREE.Vector3[]; lookTargets: THREE.Vector3[]; closed: boolean } {
  const cx = bounds.center.x;
  const cz = bounds.center.z;
  const safeSkyY = Math.max(24, bounds.maxY + 12);
  const orbitR = Math.max(28, bounds.radius * 0.92);

  if (tourType === 'park_tour') {
    const px = city.calendarPark.origin.x + city.calendarPark.width / 2;
    const pz = city.calendarPark.origin.z + city.calendarPark.depth / 2;
    const pw = Math.max(20, city.calendarPark.width);
    return {
      positions: [
        new THREE.Vector3(px - pw * 0.55, 11, pz + 16),
        new THREE.Vector3(px - pw * 0.2, 8, pz + 12),
        new THREE.Vector3(px + pw * 0.25, 8.5, pz + 11),
        new THREE.Vector3(px + pw * 0.58, 12, pz + 15),
        new THREE.Vector3(px + pw * 0.2, 13, pz - 12),
        new THREE.Vector3(px - pw * 0.3, 12, pz - 11),
      ],
      lookTargets: [
        new THREE.Vector3(px - pw * 0.25, 1.5, pz),
        new THREE.Vector3(px, 1.8, pz),
        new THREE.Vector3(px + pw * 0.2, 1.8, pz),
        new THREE.Vector3(px + pw * 0.25, 1.5, pz),
        new THREE.Vector3(px, 1.5, pz),
        new THREE.Vector3(px - pw * 0.2, 1.5, pz),
      ],
      closed: true,
    };
  }

  if (tourType === 'district_tour' && city.districts.length > 0) {
    const sorted = [...city.districts].slice(0, 6);
    const positions: THREE.Vector3[] = [];
    const lookTargets: THREE.Vector3[] = [];
    for (const d of sorted) {
      const localMaxH = city.buildings
        .filter((b) => b.districtId === d.id)
        .reduce((m, b) => Math.max(m, b.height), 8);
      positions.push(
        new THREE.Vector3(d.center.x + 18, Math.max(16, localMaxH + 10), d.center.z + 18),
      );
      lookTargets.push(new THREE.Vector3(d.center.x, Math.min(6, localMaxH * 0.35), d.center.z));
    }
    if (positions.length === 1) {
      const p0 = positions[0]!;
      const t0 = lookTargets[0]!;
      positions.push(
        new THREE.Vector3(t0.x - 18, p0.y, t0.z + 18),
        new THREE.Vector3(t0.x - 18, p0.y, t0.z - 18),
        new THREE.Vector3(t0.x + 18, p0.y, t0.z - 18),
      );
      lookTargets.push(t0, t0, t0);
    }
    return { positions, lookTargets, closed: true };
  }

  if (tourType === 'spotlight' || tourType === 'monument_tour') {
    const featured = [...city.buildings]
      .sort((a, b) => b.metrics.stars - a.metrics.stars || b.height - a.height)
      .slice(0, 5);
    if (tourType === 'monument_tour' && city.landmarks.length > 0) {
      const positions = city.landmarks.slice(0, 6).map(
        (lm, i) =>
          new THREE.Vector3(
            lm.position.x + Math.cos(i) * 14,
            14,
            lm.position.z + Math.sin(i) * 14,
          ),
      );
      const lookTargets = city.landmarks
        .slice(0, 6)
        .map((lm) => new THREE.Vector3(lm.position.x, 1.5, lm.position.z));
      if (positions.length >= 3) return { positions, lookTargets, closed: true };
    }
    if (featured.length >= 2) {
      const positions = featured.map(
        (b, idx) =>
          new THREE.Vector3(
            b.position.x + Math.cos(idx * 1.4) * 16,
            Math.max(15, b.height + 9),
            b.position.z + Math.sin(idx * 1.4) * 16,
          ),
      );
      const lookTargets = featured.map(
        (b) => new THREE.Vector3(b.position.x, Math.max(2, b.height * 0.45), b.position.z),
      );
      return { positions, lookTargets, closed: true };
    }
  }

  if (tourType === 'ground_level') {
    // Cruises cleanly along the wide central civic ring / park avenue above street furniture
    const r = Math.max(11, Math.min(20, bounds.radius * 0.35));
    return {
      positions: [
        new THREE.Vector3(r, 4.2, 0),
        new THREE.Vector3(0, 4.2, r),
        new THREE.Vector3(-r, 4.2, 0),
        new THREE.Vector3(0, 4.2, -r),
      ],
      lookTargets: [
        new THREE.Vector3(0, 4.0, 0),
        new THREE.Vector3(0, 4.0, 0),
        new THREE.Vector3(0, 4.0, 0),
        new THREE.Vector3(0, 4.0, 0),
      ],
      closed: true,
    };
  }

  if (tourType === 'overview') {
    // Establishing shot: skim the water, climb over the skyline, drift past the towers, return.
    const r = bounds.radius;
    const top = bounds.maxY;
    const shot = (a: number, dist: number, y: number, lookA: number, lookR: number, lookY: number) => ({
      p: new THREE.Vector3(cx + Math.cos(a) * r * dist, y, cz + Math.sin(a) * r * dist),
      t: new THREE.Vector3(cx + Math.cos(lookA) * r * lookR, lookY, cz + Math.sin(lookA) * r * lookR),
    });
    const shots = [
      shot(1.25, 1.75, 6, 4.4, 0.1, top * 0.42),
      shot(0.95, 1.35, 9 + top * 0.25, 4.2, 0.12, top * 0.36),
      shot(0.45, 1.05, 14 + top * 0.6, 3.6, 0.12, top * 0.3),
      shot(-0.3, 1.1, 18 + top, 3.0, 0.1, top * 0.22),
      shot(-1.2, 1.25, 22 + top, 1.6, 0.1, top * 0.2),
      shot(-2.2, 1.2, 20 + top, 0.8, 0.1, top * 0.22),
      shot(-3.2, 1.15, 16 + top * 0.8, 0, 0.12, top * 0.3),
      shot(-4.2, 1.45, 11 + top * 0.35, 5.0, 0.12, top * 0.36),
    ];
    return { positions: shots.map((s) => s.p), lookTargets: shots.map((s) => s.t), closed: true };
  }

  // isometric_flyover / orbit_showcase
  const elevation = tourType === 'isometric_flyover' ? safeSkyY * 1.05 : safeSkyY * 0.88;
  const pointsCount = 6;
  const positions: THREE.Vector3[] = [];
  const lookTargets: THREE.Vector3[] = [];
  for (let i = 0; i < pointsCount; i += 1) {
    const a = (i / pointsCount) * Math.PI * 2;
    const wave = tourType === 'isometric_flyover' ? Math.sin(a * 2) * 5 : 0;
    positions.push(
      new THREE.Vector3(
        cx + Math.cos(a) * orbitR * 0.85,
        elevation + wave,
        cz + Math.sin(a) * orbitR * 0.85,
      ),
    );
    lookTargets.push(new THREE.Vector3(cx, Math.max(2, bounds.maxY * 0.2), cz));
  }
  return { positions, lookTargets, closed: true };
}

/** Quintic ease used by every camera flight: zero velocity and acceleration at both ends. */
export function easeFlight(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return k * k * k * (k * (k * 6 - 15) + 10);
}

const flightA = new THREE.Vector3();
const flightB = new THREE.Vector3();
const sphereA = new THREE.Spherical();
const sphereB = new THREE.Spherical();

/**
 * Samples a camera flight. The look-at point leads slightly while the camera swings around it on a
 * spherical arc, so long moves read as crane shots rather than straight-line interpolation.
 */
export function sampleCameraFlight(
  from: { position: THREE.Vector3; target: THREE.Vector3 },
  to: { position: THREE.Vector3; target: THREE.Vector3 },
  t: number,
  out: { position: THREE.Vector3; target: THREE.Vector3 },
): void {
  const k = easeFlight(t);
  const lead = easeFlight(Math.min(1, t * 1.18));
  out.target.lerpVectors(from.target, to.target, lead);
  flightA.subVectors(from.position, from.target);
  flightB.subVectors(to.position, to.target);
  sphereA.setFromVector3(flightA);
  sphereB.setFromVector3(flightB);
  let turn = sphereB.theta - sphereA.theta;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const travel = from.target.distanceTo(to.target);
  const arc = Math.sin(Math.PI * k) * Math.min(18, travel * 0.16);
  sphereA.set(
    Math.exp(Math.log(sphereA.radius) + (Math.log(sphereB.radius) - Math.log(sphereA.radius)) * k) + arc,
    sphereA.phi + (sphereB.phi - sphereA.phi) * k,
    sphereA.theta + turn * k,
  );
  out.position.setFromSpherical(sphereA).add(out.target);
  if (k >= 1) out.position.copy(to.position);
}

/** Flight time grows with distance but stays inside a comfortable window. */
export function flightDuration(from: THREE.Vector3, to: THREE.Vector3): number {
  return Math.max(0.9, Math.min(3.4, 0.9 + from.distanceTo(to) / 70));
}
