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
  type CinematicTourType,
} from '@gitcity/renderer-3d';
import type { CityModel } from '@gitcity/shared-types';
import type { CameraCommand } from '../stores/cityStore.js';

type OrbitControlsImpl = ComponentRef<typeof OrbitControls>;

interface CameraRigProps {
  city: CityModel;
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

export function CameraRig({
  city,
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
  const { camera, size, gl, invalidate } = useThree();

  const cityBounds = useMemo(() => computeCitySceneBounds(city), [city]);
  const limits = useMemo(() => computeZoomLimits(cityBounds), [cityBounds]);

  const desiredPos = useRef(new THREE.Vector3(45, 38, 45));
  const desiredTarget = useRef(new THREE.Vector3(0, 2, 0));
  const desiredOrthoZoom = useRef(9);
  const transitioning = useRef(false);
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

  const lastFramedKeyRef = useRef<string>('');
  const lastCommandNonceRef = useRef<number>(0);
  const keysPressed = useRef(new Set<string>());
  const tourProgressRef = useRef(0);
  const fpsFramesRef = useRef(0);
  const fpsElapsedRef = useRef(0);

  // Build Catmull-Rom spline tour paths for cinematic tours
  const tourCurves = useMemo(() => {
    const wp = buildCinematicTourWaypoints(cinematicTourType, city, cityBounds);
    if (wp.positions.length < 2) return null;
    return {
      posCurve: new THREE.CatmullRomCurve3(wp.positions, wp.closed, 'catmullrom', 0.5),
      targetCurve: new THREE.CatmullRomCurve3(wp.lookTargets, wp.closed, 'catmullrom', 0.5),
    };
  }, [cinematicTourType, city, cityBounds]);

  // Initial fit-to-city ONLY when user or layout geometry changes (never on theme change!)
  const cityLayoutKey = `${city.username.toLowerCase()}:${city.seed}:${city.buildings.length}:${Math.round(
    cityBounds.width,
  )}:${Math.round(cityBounds.depth)}`;

  useEffect(() => {
    if (lastFramedKeyRef.current === cityLayoutKey) return;
    lastFramedKeyRef.current = cityLayoutKey;

    const pose = computeCameraPresetPose(cameraMode, cityBounds, size.width, size.height);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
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
    transitioning.current = false;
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
    } else if (savedBeforeTour.current && controlsRef.current && !transitioning.current) {
      savedBeforeTour.current = null;
    }
  }, [cameraMode, camera]);

  // Process explicit unified camera commands
  useEffect(() => {
    if (!cameraCommand || cameraCommand.nonce === lastCommandNonceRef.current) return;
    lastCommandNonceRef.current = cameraCommand.nonce;
    const controls = controlsRef.current;

    if (cameraCommand.type === 'zoom_in' || cameraCommand.type === 'zoom_out') {
      transitioning.current = false;
      const targetVec = controls ? controls.target : desiredTarget.current;
      const isOrtho = Boolean((camera as THREE.OrthographicCamera).isOrthographicCamera);
      const currentOrthoZoom = isOrtho ? (camera as THREE.OrthographicCamera).zoom : desiredOrthoZoom.current;

      const stepped = applyZoomStep({
        orthographic: isOrtho,
        cameraPosition: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        target: { x: targetVec.x, y: targetVec.y, z: targetVec.z },
        orthoZoom: currentOrthoZoom,
        stepDelta: cameraCommand.type === 'zoom_in' ? 1 : -1,
        limits,
      });

      if (isOrtho) {
        const orthoCam = camera as THREE.OrthographicCamera;
        orthoCam.zoom = stepped.orthoZoom;
        orthoCam.updateProjectionMatrix();
        desiredOrthoZoom.current = stepped.orthoZoom;
        lastPose.current.orthoZoom = stepped.orthoZoom;
      } else {
        camera.position.set(stepped.position.x, stepped.position.y, stepped.position.z);
        desiredPos.current.copy(camera.position);
        lastPose.current.pos.copy(camera.position);
      }
      controls?.update();
      invalidate();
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
      transitioning.current = true;
      invalidate();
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
    transitioning.current = true;
    invalidate();
  }, [cameraCommand, camera, cameraMode, cityBounds, limits, size.width, size.height, invalidate]);

  // Interrupt transitions & cinematic mode immediately when user interacts via wheel/touch
  useEffect(() => {
    const dom = gl.domElement;
    const cancelAutoMotion = () => {
      transitioning.current = false;
      if (cameraMode === 'cinematic') {
        onInterruptCinematic();
      }
    };
    dom.addEventListener('wheel', cancelAutoMotion, { passive: true });
    return () => {
      dom.removeEventListener('wheel', cancelAutoMotion);
    };
  }, [gl.domElement, cameraMode, onInterruptCinematic]);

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

    if (transitioning.current) {
      const alpha = animationsEnabled ? Math.min(1, delta * 5.2) : 1;
      camera.position.lerp(desiredPos.current, alpha);
      controls.target.lerp(desiredTarget.current, alpha);

      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const orthoCam = camera as THREE.OrthographicCamera;
        orthoCam.zoom += (desiredOrthoZoom.current - orthoCam.zoom) * alpha;
        orthoCam.updateProjectionMatrix();
        lastPose.current.orthoZoom = orthoCam.zoom;
      }

      controls.update();
      lastPose.current.pos.copy(camera.position);
      lastPose.current.target.copy(controls.target);
      invalidate();

      if (
        camera.position.distanceTo(desiredPos.current) < 0.25 &&
        controls.target.distanceTo(desiredTarget.current) < 0.25
      ) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
        controls.update();
        transitioning.current = false;
      }
      return;
    }

    if (cameraMode === 'cinematic' && cinematicPlaying && animationsEnabled && tourCurves) {
      const durationSec = Math.max(12, 34 / Math.max(0.25, cinematicSpeed));
      tourProgressRef.current = (tourProgressRef.current + delta / durationSec) % 1;
      const u = tourProgressRef.current;
      const nextPos = tourCurves.posCurve.getPointAt(u);
      const nextTarget = tourCurves.targetCurve.getPointAt(u);
      camera.position.lerp(nextPos, Math.min(1, delta * 3.5));
      controls.target.lerp(nextTarget, Math.min(1, delta * 3.5));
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
        move.normalize().multiplyScalar(delta * 20);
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
      dampingFactor={0.08}
      minDistance={limits.minDistance}
      maxDistance={limits.maxDistance}
      minZoom={limits.minOrthoZoom}
      maxZoom={limits.maxOrthoZoom}
      maxPolarAngle={Math.PI / 2 - 0.04}
      screenSpacePanning={false}
      onStart={() => {
        transitioning.current = false;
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
