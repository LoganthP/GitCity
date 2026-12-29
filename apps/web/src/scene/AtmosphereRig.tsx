import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  applyLightingToUniforms,
  blendLighting,
  cloneLighting,
  createSkyMaterial,
  resolveCinematicLighting,
  sunDirection,
  type CityWeather,
  type QualitySettings,
  type ResolvedAtmosphere,
} from '@gitcity/renderer-3d';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { CityWorld } from './cityWorld.js';

interface AtmosphereRigProps {
  world: CityWorld;
  theme: ThemeManifest;
  atmosphere: ResolvedAtmosphere;
  weather: CityWeather;
  quality: QualitySettings;
  shadowsEnabled: boolean;
  customSky: boolean;
  /** Clouds, foliage, water and weather advance only while motion is allowed. */
  motionEnabled: boolean;
  animationSpeed: number;
  smoothTransitions: boolean;
}

/**
 * Owns the sky, sun, fill light, image-based lighting and exposure. Time-of-day and weather changes
 * are blended every frame, and the environment map is re-baked from the live sky while it changes.
 */
export function AtmosphereRig({
  world,
  theme,
  atmosphere,
  weather,
  quality,
  shadowsEnabled,
  customSky,
  motionEnabled,
  animationSpeed,
  smoothTransitions,
}: AtmosphereRigProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const { uniforms } = world;

  const target = useMemo(
    () => resolveCinematicLighting(theme, atmosphere, weather, { customSky }),
    [theme, atmosphere, weather, customSky],
  );
  const current = useRef(cloneLighting(target));
  const settled = useRef(false);
  const environmentDirty = useRef(1);
  useEffect(() => {
    environmentDirty.current = 1;
  }, [quality.shading]);
  const lastBake = useRef(-1);
  const frame = useRef(0);

  const sunRef = useRef<THREE.DirectionalLight>(null);
  const fillRef = useRef<THREE.HemisphereLight>(null);
  const skyRef = useRef<THREE.Mesh>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  const focus = useMemo(() => new THREE.Vector3(), []);

  const skyMaterial = useMemo(() => createSkyMaterial(uniforms, 'view', quality.shading === 'lite'), [uniforms, quality.shading]);
  const bake = useMemo(() => {
    const envScene = new THREE.Scene();
    const material = createSkyMaterial(uniforms, 'environment');
    const geometry = new THREE.SphereGeometry(5, 32, 20);
    envScene.add(new THREE.Mesh(geometry, material));
    return { envScene, material, geometry, target: null as THREE.WebGLRenderTarget | null };
  }, [uniforms]);
  const pmrem = useMemo(() => new THREE.PMREMGenerator(gl), [gl]);

  useEffect(() => {
    settled.current = false;
    invalidate();
  }, [target, invalidate]);

  useEffect(
    () => () => {
      skyMaterial.dispose();
      bake.material.dispose();
      bake.geometry.dispose();
      bake.target?.dispose();
      bake.target = null;
      scene.environment = null;
      pmrem.dispose();
      lastBake.current = -1;
      environmentDirty.current = 1;
    },
    [skyMaterial, bake, pmrem, scene],
  );

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, shadowsEnabled]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    if (motionEnabled) uniforms.uTime.value += delta * animationSpeed;

    const light = current.current;
    if (!settled.current) {
      const rest = blendLighting(light, target, smoothTransitions ? 1 - Math.exp(-delta * 1.9) : 1);
      environmentDirty.current = Math.max(environmentDirty.current, rest);
      if (rest < 0.002) {
        blendLighting(light, target, 1);
        settled.current = true;
        environmentDirty.current = 1;
      } else {
        invalidate();
      }
    }
    applyLightingToUniforms(uniforms, light);

    // Re-bake reflections from the live sky, throttled while the day moves on.
    const now = state.clock.elapsedTime;
    const lite = quality.shading === 'lite';
    if (lite) scene.environment = null;
    if (!lite && environmentDirty.current > 0.012 && (lastBake.current < 0 || now - lastBake.current > 0.3 || settled.current)) {
      const next = pmrem.fromScene(bake.envScene, 0.02, 0.1, 20);
      scene.environment = next.texture;
      bake.target?.dispose();
      bake.target = next;
      lastBake.current = now;
      environmentDirty.current = 0;
    }
    scene.environmentIntensity = light.environmentIntensity;
    gl.toneMappingExposure = light.exposure;

    const cam = state.camera;
    skyRef.current?.position.copy(cam.position);
    const controls = state.controls as unknown as { target?: THREE.Vector3 } | null;
    if (controls?.target) focus.copy(controls.target);

    if (fillRef.current) {
      fillRef.current.color.copy(light.fillSky);
      fillRef.current.groundColor.copy(light.fillGround);
      fillRef.current.intensity = light.fillIntensity * (lite ? 2.6 - light.night * 1.2 : 1);
    }
    const sun = sunRef.current;
    if (sun) {
      sun.color.copy(light.sunColor);
      sun.intensity = light.sunIntensity;
      if (shadowsEnabled) {
        // Fit the shadow frustum to what is on screen: crisp at street level, wide from the air.
        const distance = cam.position.distanceTo(focus);
        const wanted = Math.max(20, Math.min(104, distance * 0.66));
        const half = 20 * Math.pow(1.2, Math.ceil(Math.log(wanted / 20) / Math.log(1.2)));
        const shadowCam = sun.shadow.camera;
        if (shadowCam.right !== half) {
          shadowCam.left = -half;
          shadowCam.right = half;
          shadowCam.top = half;
          shadowCam.bottom = -half;
          shadowCam.near = 1;
          shadowCam.far = 420;
          shadowCam.updateProjectionMatrix();
          sun.shadow.normalBias = half * 0.0011;
          sun.shadow.bias = -0.00035;
          gl.shadowMap.needsUpdate = true;
        }
        const texel = ((half * 2) / quality.shadowMapSize) * 16;
        focus.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
        frame.current += 1;
        if (frame.current % quality.shadowInterval === 0 || !motionEnabled) gl.shadowMap.needsUpdate = true;
      }
      sunTarget.position.copy(focus);
      sunTarget.updateMatrixWorld();
      sunDirection(light, sun.position).multiplyScalar(200).add(focus);
    }
  }, -1);

  return (
    <>
      <mesh
        ref={skyRef}
        name="sky-dome"
        frustumCulled={false}
        renderOrder={-10}
        material={skyMaterial}
        userData={{ glbExclude: true }}
      >
        <sphereGeometry args={[300, 48, 32]} />
      </mesh>
      <hemisphereLight ref={fillRef} />
      <primitive object={sunTarget} />
      <directionalLight
        key={`sun-${quality.shadowMapSize}`}
        ref={sunRef}
        target={sunTarget}
        castShadow={shadowsEnabled}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
      />
    </>
  );
}
