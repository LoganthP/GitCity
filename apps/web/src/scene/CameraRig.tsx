import { type ComponentRef, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  applyZoomStep,
  buildCinematicTourWaypoints,
  clampOrbitTarget,
  computeCameraPresetPose,
  computeCitySceneBounds,
  computeOrthoFitZoom,
  computeSafeFocusPose,
  computeZoomLimits,
  type CameraViewMode,
  easeFlight,
  flightDuration,
  sampleCameraFlight,
  type CinematicTourType,
  type UrbanLayout,
} from '@gitcity/renderer-3d';
import type { CityModel } from '@gitcity/shared-types';
import type { CameraCommand } from '../stores/cityStore.js';

type OrbitControlsImpl = ComponentRef<typeof OrbitControls>;

interface CameraRigProps {
  city: CityModel;
  layout: UrbanLayout;
  cameraMode: CameraViewMode;
  orthographic: boolean;
  cameraCommand: CameraCommand | null;
  cinematicTourType: CinematicTourType;
  cinematicPlaying: boolean;
  cinematicSpeed: number;
  animationsEnabled: boolean;
  onInterruptCinematic: () => void;
  onFpsSample?: (fps: number) => void;
}

/** OrbitControls applies its damping once per frame; this is that same glide expressed per second. */
const GLIDE_PER_SECOND = -Math.log(1 - 0.055) * 60;
const ZOOM_PER_SECOND = 9;
/** Same distance per wheel notch as OrbitControls at zoomSpeed 0.85. */
const ZOOM_PER_PIXEL = -Math.log(0.95) * 0.85 * 0.01;

interface CameraFlight {
  from: { position: THREE.Vector3; target: THREE.Vector3; zoom: number };
  elapsed: number;
  duration: number;
}

export function CameraRig({
  city,
  layout,
  cameraMode,
  orthographic,
  cameraCommand,
  cinematicTourType,
  cinematicPlaying,
  cinematicSpeed,
  animationsEnabled,
  onInterruptCinematic,
  onFpsSample,
}: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera, size, gl, events, invalidate } = useThree();

  const cityBounds = useMemo(() => computeCitySceneBounds(city), [city]);
  const limits = useMemo(() => computeZoomLimits(cityBounds), [cityBounds]);

  const desiredPos = useRef(new THREE.Vector3(45, 38, 45));
  const desiredTarget = useRef(new THREE.Vector3(0, 2, 0));
  const desiredOrthoZoom = useRef(9);
  const flight = useRef<CameraFlight | null>(null);
  const pose = useMemo(() => ({ position: new THREE.Vector3(), target: new THREE.Vector3() }), []);
  const animationsRef = useRef(animationsEnabled);
  animationsRef.current = animationsEnabled;
  const savedBeforeTour = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);

  const lastPose = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    orthoZoom: number;
  }>({
    pos: new THREE.Vector3(45, 38, 45),
    target: new THREE.Vector3(0, 2, 0),
    orthoZoom: 9,
  });

  /** Flies from wherever the camera is now to the desired pose. */
  const startFlight = (seconds?: number) => {
    const controls = controlsRef.current;
    const from = {
      position: camera.position.clone(),
      target: controls ? controls.target.clone() : lastPose.current.target.clone(),
      zoom: (camera as THREE.OrthographicCamera).isOrthographicCamera
        ? (camera as THREE.OrthographicCamera).zoom
        : desiredOrthoZoom.current,
    };
    flight.current = {
      from,
      elapsed: 0,
      duration: animationsRef.current ? seconds ?? flightDuration(from.position, desiredPos.current) : 0,
    };
    invalidate();
  };

  const lastFramedKeyRef = useRef<string>('');
  const lastCommandNonceRef = useRef<number>(0);
  const keysPressed = useRef(new Set<string>());
  const tourProgressRef = useRef(0);
  const tourBlend = useRef(0);

  const keepAboveGround = () => {
    const floor = layout.heightAt(camera.position.x, camera.position.z) + 0.75;
    if (camera.position.y < floor) camera.position.y = floor;
  };
  const fpsFramesRef = useRef(0);
  const fpsElapsedRef = useRef(0);

  // Build Catmull-Rom spline tour paths for cinematic tours
  const tourCurves = useMemo(() => {
    let { positions, lookTargets, closed } = buildCinematicTourWaypoints(cinematicTourType, city, cityBounds);
    if (cinematicTourType === 'ground_level') {
      // Real street level: ride along an actual traffic lane, looking down the road.
      const lane = layout.lanes.find((l) => l.kind === 'avenue') ?? layout.lanes[0];
      if (lane) {
        const every = Math.max(1, Math.round(lane.points.length / 60));
        const path = lane.points.filter((_, i) => i % every === 0);
        const eye = 1.15;
        positions = path.map((p) => new THREE.Vector3(p.x, p.y + eye, p.z));
        lookTargets = path.map((_, i) => {
          const q = path[(i + 4) % path.length]!;
          return new THREE.Vector3(q.x, q.y + eye + 0.35, q.z);
        });
        closed = true;
      }
    }
    if (positions.length < 2) return null;
    const curve = (points: THREE.Vector3[]) => {
      const c = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
      c.arcLengthDivisions = 400;
      return c;
    };
    const posCurve = curve(positions);
    return { posCurve, targetCurve: curve(lookTargets), length: posCurve.getLength() };
  }, [cinematicTourType, city, cityBounds, layout]);

  // Initial fit-to-city ONLY when user or layout geometry changes (never on theme change!)
  const cityLayoutKey = `${city.username.toLowerCase()}:${city.seed}:${city.buildings.length}:${Math.round(
    cityBounds.width,
  )}:${Math.round(cityBounds.depth)}`;

  useEffect(() => {
    if (lastFramedKeyRef.current === cityLayoutKey) return;
    lastFramedKeyRef.current = cityLayoutKey;

    const pose = computeCameraPresetPose(cameraMode, cityBounds, size.width, size.height);
    // Opening shot: start wide and off-axis, then settle into the hero composition.
    const intro =
      animationsRef.current && !orthographic && (cameraMode === 'isometric' || cameraMode === 'perspective');
    const opening = new THREE.Vector3(
      pose.position.x - pose.target.x,
      pose.position.y - pose.target.y,
      pose.position.z - pose.target.z,
    );
    if (intro) {
      opening.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.62).multiplyScalar(1.34);
      opening.y *= 1.25;
    }
    camera.position.set(pose.target.x + opening.x, pose.target.y + opening.y, pose.target.z + opening.z);
    desiredPos.current.set(pose.position.x, pose.position.y, pose.position.z);
    desiredTarget.current.set(pose.target.x, pose.target.y, pose.target.z);
    const orthoFit = pose.orthoZoom ?? computeOrthoFitZoom(cityBounds, size.width, size.height);
    desiredOrthoZoom.current = orthoFit;

    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const orthoCam = camera as THREE.OrthographicCamera;
      orthoCam.zoom = orthoFit;
      orthoCam.updateProjectionMatrix();
    }
    if (controlsRef.current) {
      controlsRef.current.target.set(pose.target.x, pose.target.y, pose.target.z);
      controlsRef.current.update();
    }
    lastPose.current.pos.copy(camera.position);
    lastPose.current.target.set(pose.target.x, pose.target.y, pose.target.z);
    lastPose.current.orthoZoom = orthoFit;
    if (intro) startFlight(4.6);
    else flight.current = null;
    invalidate();
  }, [cityLayoutKey, cameraMode, cityBounds, size.width, size.height, camera, invalidate]);

  // Keep camera synced seamlessly when toggling Perspective <-> Orthographic projection
  useEffect(() => {
    const controls = controlsRef.current;
    camera.position.copy(lastPose.current.pos);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const orthoCam = camera as THREE.OrthographicCamera;
      const fitZoom = computeOrthoFitZoom(cityBounds, size.width, size.height);
      const nextZoom =
        lastPose.current.orthoZoom > 0 ? lastPose.current.orthoZoom : fitZoom;
      orthoCam.zoom = Math.max(limits.minOrthoZoom, Math.min(limits.maxOrthoZoom, nextZoom));
      orthoCam.updateProjectionMatrix();
    } else if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const perspCam = camera as THREE.PerspectiveCamera;
      perspCam.aspect = Math.max(0.2, size.width / Math.max(1, size.height));
      perspCam.updateProjectionMatrix();
    }
    if (controls) {
      controls.target.copy(lastPose.current.target);
      controls.update();
    }
    invalidate();
  }, [camera, orthographic, cityBounds, limits.minOrthoZoom, limits.maxOrthoZoom, size.width, size.height, invalidate]);

  // Recalculate projection frustum reliably on viewport or panel resize
  useEffect(() => {
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const perspCam = camera as THREE.PerspectiveCamera;
      perspCam.aspect = Math.max(0.2, size.width / Math.max(1, size.height));
      perspCam.updateProjectionMatrix();
    } else if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const orthoCam = camera as THREE.OrthographicCamera;
      orthoCam.left = -size.width / 2;
      orthoCam.right = size.width / 2;
      orthoCam.top = size.height / 2;
      orthoCam.bottom = -size.height / 2;
      orthoCam.updateProjectionMatrix();
    }
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  // Save/restore camera state around cinematic mode
  useEffect(() => {
    if (cameraMode === 'cinematic') {
      if (!savedBeforeTour.current && controlsRef.current) {
        savedBeforeTour.current = {
          pos: camera.position.clone(),
          target: controlsRef.current.target.clone(),
        };
      }
      tourProgressRef.current = 0;
      tourBlend.current = 0;
    } else if (savedBeforeTour.current && controlsRef.current && !flight.current) {
      savedBeforeTour.current = null;
    }
  }, [cameraMode, camera]);

  // Process explicit unified camera commands
  useEffect(() => {
    if (!cameraCommand || cameraCommand.nonce === lastCommandNonceRef.current) return;
    lastCommandNonceRef.current = cameraCommand.nonce;
    const controls = controlsRef.current;

    if (cameraCommand.type === 'zoom_in' || cameraCommand.type === 'zoom_out') {
      // Repeated clicks accumulate from the pose already being approached.
      const inFlight = flight.current !== null;
      if (!inFlight) {
        desiredPos.current.copy(camera.position);
        desiredTarget.current.copy(controls ? controls.target : lastPose.current.target);
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
          desiredOrthoZoom.current = (camera as THREE.OrthographicCamera).zoom;
        }
      }
      const stepped = applyZoomStep({
        orthographic: Boolean((camera as THREE.OrthographicCamera).isOrthographicCamera),
        cameraPosition: desiredPos.current,
        target: desiredTarget.current,
        orthoZoom: desiredOrthoZoom.current,
        stepDelta: cameraCommand.type === 'zoom_in' ? 1 : -1,
        limits,
      });
      desiredPos.current.set(stepped.position.x, stepped.position.y, stepped.position.z);
      desiredOrthoZoom.current = stepped.orthoZoom;
      startFlight(0.55);
      return;
    }

    if (cameraCommand.type === 'focus_point' && cameraCommand.target) {
      const pose = computeSafeFocusPose(
        cameraCommand.target,
        cameraCommand.target.height ?? 6,
        cameraCommand.target.radius ?? 3.5,
        cityBounds,
        camera.position,
      );
      desiredPos.current.set(pose.position.x, pose.position.y, pose.position.z);
      desiredTarget.current.set(pose.target.x, pose.target.y, pose.target.z);
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        desiredOrthoZoom.current = Math.min(limits.maxOrthoZoom, Math.max(14, computeOrthoFitZoom(cityBounds, size.width, size.height) * 2.2));
      }
      startFlight();
      return;
    }

    // fit_city, reset, or preset
    const targetMode =
      cameraCommand.mode ??
      (cameraCommand.type === 'reset' ? 'isometric' : cameraMode === 'cinematic' ? 'isometric' : cameraMode);
    const pose = computeCameraPresetPose(targetMode, cityBounds, size.width, size.height);
    desiredPos.current.set(pose.position.x, pose.position.y, pose.position.z);
    desiredTarget.current.set(pose.target.x, pose.target.y, pose.target.z);
    desiredOrthoZoom.current =
      pose.orthoZoom ?? computeOrthoFitZoom(cityBounds, size.width, size.height);
    if (targetMode === 'first_person') {
      const street = streetView(layout);
      if (street) {
        desiredPos.current.copy(street.position);
        desiredTarget.current.copy(street.target);
      }
    }
    startFlight();
  }, [cameraCommand, camera, cameraMode, cityBounds, layout, limits, size.width, size.height, invalidate]);

  // The wheel feeds a zoom that eases out over the next frames, where OrbitControls would jump one
  // step per notch. Any wheel movement also takes over from a camera flight or tour.
  const pendingZoom = useRef(0);
  useEffect(() => {
    const dom = (events.connected as HTMLElement | undefined) ?? gl.domElement;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      flight.current = null;
      if (cameraMode === 'cinematic') onInterruptCinematic();
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * (e.ctrlKey ? 10 : 1);
      const limit = 0.9;
      pendingZoom.current = Math.max(-limit, Math.min(limit, pendingZoom.current + pixels * ZOOM_PER_PIXEL));
      invalidate();
    };
    dom.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => dom.removeEventListener('wheel', onWheel, { capture: true });
  }, [events.connected, gl.domElement, cameraMode, onInterruptCinematic, invalidate]);

  // The first frames upload textures and geometry, so the opening shot waits for them to pass.
  const settling = useRef(0);

  // Keyboard navigation for first-person exploration
  useEffect(() => {
    if (cameraMode !== 'first_person') {
      keysPressed.current.clear();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keysPressed.current.add(e.key.toLowerCase());
      invalidate();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [cameraMode, invalidate]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const controls = controlsRef.current;
    if (!controls) return;

    // Real FPS measurement
    if (onFpsSample) {
      fpsFramesRef.current += 1;
      fpsElapsedRef.current += rawDelta;
      if (fpsElapsedRef.current >= 1.8) {
        const fps = Math.round(fpsFramesRef.current / fpsElapsedRef.current);
        fpsFramesRef.current = 0;
        fpsElapsedRef.current = 0;
        onFpsSample(fps);
      }
    }

    controls.dampingFactor = 1 - Math.exp(-delta * GLIDE_PER_SECOND);

    const active = flight.current;
    if (active) {
      if (settling.current < 3) {
        settling.current = rawDelta < 0.11 ? settling.current + 1 : settling.current + 0.34;
        invalidate();
        return;
      }
      active.elapsed += delta;
      const t = active.duration > 0 ? Math.min(1, active.elapsed / active.duration) : 1;
      sampleCameraFlight(
        active.from,
        { position: desiredPos.current, target: desiredTarget.current },
        t,
        pose,
      );
      controls.target.copy(pose.target);
      camera.position.copy(pose.position);
      keepAboveGround();

      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const orthoCam = camera as THREE.OrthographicCamera;
        orthoCam.zoom = active.from.zoom + (desiredOrthoZoom.current - active.from.zoom) * easeFlight(t);
        orthoCam.updateProjectionMatrix();
        lastPose.current.orthoZoom = orthoCam.zoom;
      }
      if (t >= 1) flight.current = null;
      pendingZoom.current = 0;
      controls.update();
      lastPose.current.pos.copy(camera.position);
      lastPose.current.target.copy(controls.target);
      invalidate();
      return;
    }

    if (pendingZoom.current !== 0) {
      const rest = pendingZoom.current;
      const step = Math.abs(rest) < 0.0006 ? rest : rest * (1 - Math.exp(-delta * ZOOM_PER_SECOND));
      pendingZoom.current = rest - step;
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const orthoCam = camera as THREE.OrthographicCamera;
        orthoCam.zoom = Math.max(limits.minOrthoZoom, Math.min(limits.maxOrthoZoom, orthoCam.zoom * Math.exp(-step)));
        orthoCam.updateProjectionMatrix();
        lastPose.current.orthoZoom = orthoCam.zoom;
      } else {
        const distance = camera.position.distanceTo(controls.target);
        const wanted = Math.max(controls.minDistance, Math.min(controls.maxDistance, distance * Math.exp(step)));
        if (wanted === distance) pendingZoom.current = 0;
        else camera.position.sub(controls.target).multiplyScalar(wanted / distance).add(controls.target);
        keepAboveGround();
      }
      controls.update();
      lastPose.current.pos.copy(camera.position);
      lastPose.current.target.copy(controls.target);
      invalidate();
    }

    if (cameraMode === 'cinematic' && cinematicPlaying && animationsEnabled && tourCurves) {
      // Cruise speed follows path length, so short street rides and wide orbits both feel measured.
      const pace = cinematicTourType === 'ground_level' ? 3.4 : Math.max(5, cityBounds.radius * 0.11);
      const durationSec = Math.max(16, tourCurves.length / pace) / Math.max(0.25, cinematicSpeed);
      tourProgressRef.current = (tourProgressRef.current + delta / durationSec) % 1;
      const u = tourProgressRef.current;
      const nextPos = tourCurves.posCurve.getPointAt(u);
      const nextTarget = tourCurves.targetCurve.getPointAt(u);
      // Glide onto the rail first, then track it tightly.
      tourBlend.current = Math.min(1, tourBlend.current + delta / 3.2);
      const follow = 1 - Math.exp(-delta * (0.8 + easeFlight(tourBlend.current) * 7));
      camera.position.lerp(nextPos, follow);
      controls.target.lerp(nextTarget, follow);
      keepAboveGround();
      controls.update();
      lastPose.current.pos.copy(camera.position);
      lastPose.current.target.copy(controls.target);
      invalidate();
      return;
    }

    if (cameraMode === 'first_person' && keysPressed.current.size > 0) {
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() > 0.0001) forward.normalize();
      const right = new THREE.Vector3()
        .crossVectors(forward, new THREE.Vector3(0, 1, 0))
        .normalize();
      const move = new THREE.Vector3();

      if (keysPressed.current.has('w') || keysPressed.current.has('arrowup')) move.add(forward);
      if (keysPressed.current.has('s') || keysPressed.current.has('arrowdown')) move.sub(forward);
      if (keysPressed.current.has('d') || keysPressed.current.has('arrowright')) move.add(right);
      if (keysPressed.current.has('a') || keysPressed.current.has('arrowleft')) move.sub(right);

      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(delta * (keysPressed.current.has('shift') ? 14 : 6));
        camera.position.add(move);
        controls.target.add(move);
        const clamped = clampOrbitTarget(controls.target, cityBounds);
        const diffX = clamped.x - controls.target.x;
        const diffZ = clamped.z - controls.target.z;
        controls.target.set(clamped.x, clamped.y, clamped.z);
        camera.position.x += diffX;
        camera.position.z += diffZ;
        controls.update();
        lastPose.current.pos.copy(camera.position);
        lastPose.current.target.copy(controls.target);
        invalidate();
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.055}
      minDistance={cameraMode === 'first_person' ? 0.5 : limits.minDistance}
      maxDistance={limits.maxDistance}
      minZoom={limits.minOrthoZoom}
      maxZoom={limits.maxOrthoZoom}
      maxPolarAngle={cameraMode === 'first_person' ? Math.PI * 0.68 : Math.PI / 2 - 0.035}
      zoomSpeed={0.85}
      rotateSpeed={0.75}
      screenSpacePanning={false}
      onStart={() => {
        flight.current = null;
        if (cameraMode === 'cinematic') {
          onInterruptCinematic();
        }
      }}
      onChange={() => {
        const controls = controlsRef.current;
        if (controls) {
          const clamped = clampOrbitTarget(controls.target, cityBounds);
          if (
            clamped.x !== controls.target.x ||
            clamped.y !== controls.target.y ||
            clamped.z !== controls.target.z
          ) {
            controls.target.set(clamped.x, clamped.y, clamped.z);
          }
          keepAboveGround();
          lastPose.current.pos.copy(camera.position);
          lastPose.current.target.copy(controls.target);
          if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
            lastPose.current.orthoZoom = (camera as THREE.OrthographicCamera).zoom;
          }
        }
        invalidate();
      }}
    />
  );
}

/** A pavement viewpoint on the first avenue, looking towards the civic plaza. */
function streetView(layout: UrbanLayout): { position: THREE.Vector3; target: THREE.Vector3 } | null {
  const street = layout.streets.find((s) => s.id.startsWith('avenue-')) ?? layout.streets[0];
  if (!street || street.points.length < 2) return null;
  const outer = Math.max(1, Math.floor(street.points.length * 0.86));
  const a = street.points[outer]!;
  const b = street.points[Math.max(0, outer - 1)]!;
  const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
  const position = new THREE.Vector3(a.x, 0.95, a.z);
  return { position, target: position.clone().addScaledVector(dir, 3).setY(1.15) };
}
