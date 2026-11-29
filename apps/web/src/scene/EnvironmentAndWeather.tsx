import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { SceneLabel } from './SceneLabel.js';
import * as THREE from 'three';
import type { QualitySettings, ResolvedAtmosphere } from '@gitcity/renderer-3d';
import type { CityCustomization, CityDistrict, CityModel } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';

interface EnvironmentAndWeatherProps {
  city: CityModel;
  theme: ThemeManifest;
  customization: CityCustomization;
  quality: QualitySettings;
  atmosphere: ResolvedAtmosphere;
  animationsEnabled: boolean;
  vehiclesEnabled: boolean;
  pedestriansEnabled: boolean;
  environmentMotionEnabled: boolean;
  animationSpeed: number;
  onSelectDistrict: (district: CityDistrict) => void;
}

const SKY_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  varying vec3 vWorldPos;
  void main() {
    float h = normalize(vWorldPos).y;
    float t = pow(clamp(h, 0.0, 1.0), 0.55);
    gl_FragColor = vec4(mix(uHorizonColor, uTopColor, t), 1.0);
  }
`;

export function EnvironmentAndWeather({
  city,
  theme,
  customization,
  quality,
  atmosphere,
  animationsEnabled,
  vehiclesEnabled,
  pedestriansEnabled,
  environmentMotionEnabled,
  animationSpeed,
  onSelectDistrict,
}: EnvironmentAndWeatherProps) {
  const { invalidate } = useThree();
  const weather =
    customization.weather === 'theme_default'
      ? theme.environment.defaultWeather
      : customization.weather;

  const groundColor = customization.groundColorOverride ?? theme.palette.ground;
  const roadColor = customization.roadColorOverride ?? theme.palette.road;

  const skyShaderUniforms = useMemo(
    () => ({
      uTopColor: { value: new THREE.Color(atmosphere.skyTop) },
      uHorizonColor: { value: new THREE.Color(atmosphere.skyHorizon) },
    }),
    [],
  );

  useEffect(() => {
    skyShaderUniforms.uTopColor.value.set(atmosphere.skyTop);
    skyShaderUniforms.uHorizonColor.value.set(atmosphere.skyHorizon);
  }, [atmosphere.skyTop, atmosphere.skyHorizon, skyShaderUniforms]);

  // Bounded weather particles
  const particleCount =
    quality.particlesEnabled && weather !== 'clear' ? quality.maxParticles : 0;
  const pointsRef = useRef<THREE.Points>(null);

  const particlePositions = useMemo(() => {
    if (particleCount === 0) return new Float32Array(0);
    const arr = new Float32Array(particleCount * 3);
    const span = Math.max(city.bounds.width, city.bounds.depth, 90);
    for (let i = 0; i < particleCount; i += 1) {
      arr[i * 3] = (((i * 73) % 1000) / 1000 - 0.5) * span;
      arr[i * 3 + 1] = ((i * 197) % 1000) / 1000 * 38 + 2;
      arr[i * 3 + 2] = (((i * 431) % 1000) / 1000 - 0.5) * span;
    }
    return arr;
  }, [particleCount, city.bounds.width, city.bounds.depth]);

  // Ambient night starfield dome when dusk/night
  const nightStarPositions = useMemo(() => {
    const arr = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i += 1) {
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const phi = 0.25 + (((i * 53) % 100) / 100) * 1.1;
      const r = 185;
      arr[i * 3] = Math.cos(phi) * Math.cos(theta) * r;
      arr[i * 3 + 1] = Math.sin(phi) * r;
      arr[i * 3 + 2] = Math.cos(phi) * Math.sin(theta) * r;
    }
    return arr;
  }, []);

  // Streetlight poles along arterial roads & civic plaza
  const streetlightCoords = useMemo(() => {
    if (!customization.showRoads) return [];
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      pts.push([Math.cos(a) * 8.2, Math.sin(a) * 8.2]);
    }
    for (const road of city.roads.slice(0, 12)) {
      const len = Math.hypot(road.x2 - road.x1, road.z2 - road.z1);
      if (len < 8) continue;
      const nx = -(road.z2 - road.z1) / len;
      const nz = (road.x2 - road.x1) / len;
      const offset = road.width * 0.65;
      pts.push([
        (road.x1 + road.x2) * 0.5 + nx * offset,
        (road.z1 + road.z2) * 0.5 + nz * offset,
      ]);
    }
    return pts.slice(0, 24);
  }, [city.roads, customization.showRoads]);

  // Procedural foliage trees around plaza, avenues & city rim
  const treePositions = useMemo(() => {
    if (!customization.showDecorations || theme.environment.treeStyle === 'none') return [];
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2;
      const r = 11.8 + (i % 2) * 2.1;
      pts.push([Math.cos(angle) * r, Math.sin(angle) * r]);
    }
    return pts;
  }, [customization.showDecorations, theme.environment.treeStyle]);

  // Dynamic transportation actors (InstancedMesh)
  const vehicleCount =
    quality.preset === 'battery' || !customization.showRoads ? 0 : quality.preset === 'low' ? 6 : 14;
  const pedestrianCount =
    quality.preset === 'battery' || quality.preset === 'low' ? 0 : 16;
  const cloudCount =
    quality.preset === 'battery' || !customization.showDecorations ? 0 : 6;
  const boatCount =
    theme.environment.waterEnabled && quality.preset !== 'battery' ? 4 : 0;

  const vehicleMeshRef = useRef<THREE.InstancedMesh>(null);
  const trainGroupRef = useRef<THREE.Group>(null);
  const boatMeshRef = useRef<THREE.InstancedMesh>(null);
  const pedMeshRef = useRef<THREE.InstancedMesh>(null);
  const cloudGroupRef = useRef<THREE.Group>(null);
  const turbineRefs = useRef<Array<THREE.Group | null>>([]);
  const orbitalRingRef = useRef<THREE.Mesh>(null);
  const poleMeshRef = useRef<THREE.InstancedMesh>(null);
  const bulbMeshRef = useRef<THREE.InstancedMesh>(null);

  const railRadius = useMemo(
    () => Math.max(14, Math.min(26, Math.min(city.bounds.width, city.bounds.depth) * 0.24)),
    [city.bounds.width, city.bounds.depth],
  );
  const moatRadius = useMemo(
    () => Math.max(city.bounds.width, city.bounds.depth) * 0.56 + 14,
    [city.bounds.width, city.bounds.depth],
  );

  // Shared geometries for streetlights, vehicles, pedestrians, boats
  const vehicleGeo = useMemo(() => new THREE.BoxGeometry(0.62, 0.36, 1.15), []);
  const pedGeo = useMemo(() => new THREE.CapsuleGeometry(0.14, 0.38, 4, 6), []);
  const boatGeo = useMemo(() => new THREE.BoxGeometry(0.95, 0.32, 2.1), []);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.05, 0.07, 1.85, 6), []);
  const bulbGeo = useMemo(() => new THREE.SphereGeometry(0.14, 8, 8), []);

  useEffect(() => {
    return () => {
      vehicleGeo.dispose();
      pedGeo.dispose();
      boatGeo.dispose();
      poleGeo.dispose();
      bulbGeo.dispose();
    };
  }, [vehicleGeo, pedGeo, boatGeo, poleGeo, bulbGeo]);

  // Populate streetlights
  useEffect(() => {
    const poles = poleMeshRef.current;
    const bulbs = bulbMeshRef.current;
    if (!poles || !bulbs || streetlightCoords.length === 0) return;
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);

    streetlightCoords.forEach(([x, z], i) => {
      pos.set(x, 0.92, z);
      mat.compose(pos, quat, scale);
      poles.setMatrixAt(i, mat);

      pos.set(x, 1.9, z);
      mat.compose(pos, quat, scale);
      bulbs.setMatrixAt(i, mat);
    });
    poles.count = streetlightCoords.length;
    bulbs.count = streetlightCoords.length;
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
  }, [streetlightCoords]);

  const scratch = useMemo(
    () => ({
      mat: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
      euler: new THREE.Euler(),
      col: new THREE.Color(),
    }),
    [],
  );

  // Set static initial positions for vehicles, pedestrians, boats & colors
  useEffect(() => {
    const { mat, pos, quat, scale, col } = scratch;
    if (vehicleMeshRef.current && vehicleCount > 0) {
      for (let i = 0; i < vehicleCount; i += 1) {
        const a = (i / vehicleCount) * Math.PI * 2;
        pos.set(Math.cos(a) * 7.4, 0.24, Math.sin(a) * 7.4);
        quat.setFromEuler(new THREE.Euler(0, -a, 0));
        vehicleMeshRef.current.setMatrixAt(i, mat.compose(pos, quat, scale));
        col.set(i % 3 === 0 ? theme.palette.accent : i % 2 === 0 ? theme.palette.windowLit : '#FFFFFF');
        vehicleMeshRef.current.setColorAt(i, col);
      }
      vehicleMeshRef.current.count = vehicleCount;
      vehicleMeshRef.current.instanceMatrix.needsUpdate = true;
      if (vehicleMeshRef.current.instanceColor) vehicleMeshRef.current.instanceColor.needsUpdate = true;
    }

    if (pedMeshRef.current && pedestrianCount > 0) {
      for (let i = 0; i < pedestrianCount; i += 1) {
        const a = (i / pedestrianCount) * Math.PI * 2;
        const r = 4.5 + (i % 3) * 0.85;
        pos.set(Math.cos(a) * r, 0.35, Math.sin(a) * r);
        quat.identity();
        pedMeshRef.current.setMatrixAt(i, mat.compose(pos, quat, scale));
        col.set(i % 2 === 0 ? theme.palette.accent : theme.palette.foliage);
        pedMeshRef.current.setColorAt(i, col);
      }
      pedMeshRef.current.count = pedestrianCount;
      pedMeshRef.current.instanceMatrix.needsUpdate = true;
      if (pedMeshRef.current.instanceColor) pedMeshRef.current.instanceColor.needsUpdate = true;
    }

    if (boatMeshRef.current && boatCount > 0) {
      for (let i = 0; i < boatCount; i += 1) {
        const a = (i / boatCount) * Math.PI * 2;
        pos.set(Math.cos(a) * moatRadius, -0.22, Math.sin(a) * moatRadius);
        quat.setFromEuler(new THREE.Euler(0, -a, 0));
        boatMeshRef.current.setMatrixAt(i, mat.compose(pos, quat, scale));
      }
      boatMeshRef.current.count = boatCount;
      boatMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [vehicleCount, pedestrianCount, boatCount, moatRadius, theme, scratch]);

  // Unified animated simulation loop for vehicles, train, boats, pedestrians, weather & props
  useFrame((state, rawDelta) => {
    if (!animationsEnabled) return;
    const delta = Math.min(rawDelta, 0.05) * animationSpeed;
    const t = state.clock.elapsedTime * animationSpeed;
    const { mat, pos, quat, scale, euler } = scratch;

    // 1. Vehicles along roundabout & radial avenues
    if (vehiclesEnabled && vehicleMeshRef.current && vehicleCount > 0) {
      for (let i = 0; i < vehicleCount; i += 1) {
        if (i < 6 || city.roads.length === 0) {
          // Roundabout lane
          const dir = i % 2 === 0 ? 1 : -1;
          const r = i % 2 === 0 ? 7.3 : 8.1;
          const a = (i / 6) * Math.PI * 2 + t * 0.42 * dir;
          pos.set(Math.cos(a) * r, 0.24, Math.sin(a) * r);
          euler.set(0, -a + (dir < 0 ? Math.PI : 0), 0);
          quat.setFromEuler(euler);
        } else {
          // Travel back-and-forth along district arterial roads
          const road = city.roads[i % city.roads.length]!;
          const progress = 0.5 + 0.45 * Math.sin(t * 0.38 + i * 1.3);
          const x = road.x1 + (road.x2 - road.x1) * progress;
          const z = road.z1 + (road.z2 - road.z1) * progress;
          const yaw = Math.atan2(road.x2 - road.x1, road.z2 - road.z1);
          pos.set(x, 0.24, z);
          euler.set(0, yaw, 0);
          quat.setFromEuler(euler);
        }
        vehicleMeshRef.current.setMatrixAt(i, mat.compose(pos, quat, scale));
      }
      vehicleMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Elevated Rail Train
    if (vehiclesEnabled && trainGroupRef.current) {
      const a = t * 0.34;
      trainGroupRef.current.position.set(
        Math.cos(a) * railRadius,
        3.15,
        Math.sin(a) * railRadius,
      );
      trainGroupRef.current.rotation.y = -a;
    }

    // 3. Waterway Boats
    if (vehiclesEnabled && boatMeshRef.current && boatCount > 0) {
      for (let i = 0; i < boatCount; i += 1) {
        const a = (i / boatCount) * Math.PI * 2 + t * 0.08;
        const bob = Math.sin(t * 1.8 + i) * 0.05;
        pos.set(Math.cos(a) * moatRadius, -0.22 + bob, Math.sin(a) * moatRadius);
        euler.set(0, -a, Math.sin(t * 1.4 + i) * 0.04);
        quat.setFromEuler(euler);
        boatMeshRef.current.setMatrixAt(i, mat.compose(pos, quat, scale));
      }
      boatMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Plaza Pedestrians
    if (pedestriansEnabled && pedMeshRef.current && pedestrianCount > 0) {
      for (let i = 0; i < pedestrianCount; i += 1) {
        const dir = i % 2 === 0 ? 1 : -1;
        const r = 4.3 + (i % 3) * 0.9;
        const a = (i / pedestrianCount) * Math.PI * 2 + t * 0.28 * dir;
        const hop = Math.abs(Math.sin(t * 6 + i)) * 0.07;
        pos.set(Math.cos(a) * r, 0.35 + hop, Math.sin(a) * r);
        quat.identity();
        pedMeshRef.current.setMatrixAt(i, mat.compose(pos, quat, scale));
      }
      pedMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Environmental motion: drifting clouds, rotating turbines, orbital ring, weather
    if (environmentMotionEnabled) {
      if (cloudGroupRef.current) {
        cloudGroupRef.current.rotation.y += delta * 0.025;
      }
      if (orbitalRingRef.current) {
        orbitalRingRef.current.rotation.z += delta * 0.14;
      }
      for (let i = 0; i < turbineRefs.current.length; i += 1) {
        const turb = turbineRefs.current[i];
        if (turb) turb.rotation.z += delta * 2.4;
      }
      if (particleCount > 0 && pointsRef.current) {
        const posAttr = pointsRef.current.geometry.attributes.position as
          | THREE.BufferAttribute
          | undefined;
        if (posAttr) {
          if (weather === 'stars') {
            pointsRef.current.rotation.y += delta * 0.02 * customization.animationIntensity;
          } else {
            const fallSpeed =
              (weather === 'rain' ? 19 : weather === 'snow' ? 3.8 : 2.3) *
              customization.animationIntensity;
            const arr = posAttr.array as Float32Array;
            for (let i = 1; i < arr.length; i += 3) {
              arr[i] = (arr[i] ?? 0) - fallSpeed * delta;
              if ((arr[i] ?? 0) < 0.2) arr[i] = 38;
            }
            posAttr.needsUpdate = true;
          }
        }
      }
    }

    invalidate();
  });

  // Dispose particle geometry on change
  useEffect(() => {
    const pts = pointsRef.current;
    return () => {
      pts?.geometry?.dispose();
    };
  }, [particleCount]);

  return (
    <group name="city-environment">
      <color attach="background" args={[atmosphere.skyTop]} />
      <fogExp2 attach="fog" args={[atmosphere.fogColor, atmosphere.fogDensity]} />

      {/* Gradient Sky Dome */}
      <mesh name="sky-dome" scale={[-1, 1, 1]}>
        <sphereGeometry args={[230, 24, 16]} />
        <shaderMaterial
          vertexShader={SKY_VERT}
          fragmentShader={SKY_FRAG}
          uniforms={skyShaderUniforms}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Night / Blue Hour Starfield */}
      {atmosphere.starVisibility > 0.1 && (
        <points>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[nightStarPositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            size={1.2}
            color="#FFFFFF"
            transparent
            opacity={atmosphere.starVisibility * 0.85}
            sizeAttenuation={false}
          />
        </points>
      )}

      {/* Scene Lighting */}
      <ambientLight color={atmosphere.ambientColor} intensity={atmosphere.ambientIntensity} />
      <hemisphereLight
        color={atmosphere.hemisphereSky}
        groundColor={atmosphere.hemisphereGround}
        intensity={atmosphere.hemisphereIntensity}
      />
      <directionalLight
        position={atmosphere.sunPosition}
        color={atmosphere.sunColor}
        intensity={atmosphere.sunIntensity}
        castShadow={quality.shadows && customization.shadowQuality !== 'off'}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-camera-left={-85}
        shadow-camera-right={85}
        shadow-camera-top={85}
        shadow-camera-bottom={-85}
        shadow-camera-near={5}
        shadow-camera-far={230}
      />

      {/* Base Terrain Island */}
      <mesh position={[0, -0.28, 0]} receiveShadow>
        <boxGeometry args={[city.bounds.width + 64, 0.56, city.bounds.depth + 64]} />
        <meshStandardMaterial color={groundColor} roughness={0.92} metalness={0.02} />
      </mesh>

      {/* Tropical Beach Rim or Medieval Stone Perimeter */}
      {theme.id === 'tropical' && (
        <mesh position={[0, -0.32, 0]} receiveShadow>
          <boxGeometry args={[city.bounds.width + 72, 0.48, city.bounds.depth + 72]} />
          <meshStandardMaterial color="#F5DC9F" roughness={0.95} />
        </mesh>
      )}

      {/* Water Moat / Coastal Horizon */}
      {theme.environment.waterEnabled && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.36, 0]} receiveShadow>
          <planeGeometry args={[city.bounds.width + 260, city.bounds.depth + 260]} />
          <meshStandardMaterial
            color={theme.palette.water}
            roughness={0.18}
            metalness={0.42}
          />
        </mesh>
      )}

      {/* Optional Blueprint / Voxel grid */}
      {theme.environment.gridOverlay && (
        <gridHelper
          args={[
            Math.max(city.bounds.width, city.bounds.depth) + 44,
            52,
            theme.palette.accent,
            theme.palette.groundSecondary,
          ]}
          position={[0, 0.02, 0]}
        />
      )}

      {/* Central Civic Plaza & Fountain */}
      <group position={[0, 0.03, 0]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[6.6, 7.0, 0.1, 32]} />
          <meshStandardMaterial color={theme.palette.groundSecondary} roughness={0.75} />
        </mesh>
        {/* Plaza Roundabout Ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} receiveShadow>
          <ringGeometry args={[6.8, 8.6, 36]} />
          <meshStandardMaterial color={roadColor} roughness={0.85} />
        </mesh>
        {/* Central Civic Fountain / Emblem */}
        <mesh position={[0, 0.25, 0]} castShadow>
          <cylinderGeometry args={[1.6, 1.9, 0.38, 16]} />
          <meshStandardMaterial color={theme.palette.buildingSecondary} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <cylinderGeometry args={[1.25, 1.25, 0.08, 16]} />
          <meshStandardMaterial color={theme.palette.water} roughness={0.15} metalness={0.4} />
        </mesh>
      </group>

      {/* Elevated Monorail Ring Track */}
      {customization.showRoads && (
        <group>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 2.85, 0]}>
            <ringGeometry args={[railRadius - 0.35, railRadius + 0.35, 64]} />
            <meshStandardMaterial
              color={theme.palette.buildingSecondary}
              emissive={theme.id === 'neon' ? theme.palette.accent : '#000000'}
              emissiveIntensity={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <mesh
                key={`pillar-${i}`}
                position={[Math.cos(a) * railRadius, 1.4, Math.sin(a) * railRadius]}
                castShadow
              >
                <cylinderGeometry args={[0.2, 0.28, 2.8, 6]} />
                <meshStandardMaterial color={theme.palette.road} />
              </mesh>
            );
          })}
          {/* Multi-car automated rail train */}
          {vehiclesEnabled && (
            <group ref={trainGroupRef} position={[railRadius, 3.15, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.75, 0.65, 2.6]} />
                <meshStandardMaterial
                  color={theme.palette.accent}
                  emissive={theme.palette.windowLit}
                  emissiveIntensity={0.35}
                  metalness={0.4}
                />
              </mesh>
              <mesh position={[0, 0, -2.9]} castShadow>
                <boxGeometry args={[0.7, 0.6, 2.2]} />
                <meshStandardMaterial color={theme.palette.building} metalness={0.35} />
              </mesh>
            </group>
          )}
        </group>
      )}

      {/* District Ground Pads & Signs */}
      {city.districts.map((d) => {
        const w = Math.max(8, d.bounds.maxX - d.bounds.minX);
        const depth = Math.max(8, d.bounds.maxZ - d.bounds.minZ);
        const cx = (d.bounds.minX + d.bounds.maxX) / 2;
        const cz = (d.bounds.minZ + d.bounds.maxZ) / 2;
        return (
          <group key={d.id}>
            <mesh
              position={[cx, 0.015, cz]}
              receiveShadow
              onClick={(e) => {
                e.stopPropagation();
                onSelectDistrict(d);
              }}
            >
              <boxGeometry args={[w, 0.04, depth]} />
              <meshStandardMaterial color={theme.palette.groundSecondary} roughness={0.88} />
            </mesh>
            {customization.showLabels && (
              <SceneLabel
                position={[d.signPosition.x, 1.9, d.signPosition.z]}
                distanceFactor={48}
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider glass-panel whitespace-nowrap"
                borderColor={d.accentColor}
                dotColor={d.accentColor}
                parts={[{ text: d.name }]}
              />
            )}
          </group>
        );
      })}

      {/* Connected Roads + Road Markings */}
      {customization.showRoads &&
        city.roads.map((road) => {
          const dx = road.x2 - road.x1;
          const dz = road.z2 - road.z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.1) return null;
          const angle = Math.atan2(dx, dz);
          return (
            <group
              key={road.id}
              position={[(road.x1 + road.x2) / 2, 0.03, (road.z1 + road.z2) / 2]}
              rotation={[0, angle, 0]}
            >
              <mesh receiveShadow>
                <boxGeometry args={[road.width, 0.045, len]} />
                <meshStandardMaterial color={roadColor} roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.025, 0]}>
                <boxGeometry args={[0.12, 0.01, len * 0.92]} />
                <meshStandardMaterial
                  color={theme.palette.roadMarking}
                  emissive={theme.id === 'neon' ? theme.palette.roadMarking : '#000000'}
                  emissiveIntensity={0.45}
                />
              </mesh>
            </group>
          );
        })}

      {/* Streetlights */}
      {streetlightCoords.length > 0 && (
        <>
          <instancedMesh
            ref={poleMeshRef}
            args={[poleGeo, undefined, streetlightCoords.length]}
          >
            <meshStandardMaterial color="#4A5568" metalness={0.5} roughness={0.5} />
          </instancedMesh>
          <instancedMesh
            ref={bulbMeshRef}
            args={[bulbGeo, undefined, streetlightCoords.length]}
          >
            <meshStandardMaterial
              color={theme.palette.windowLit}
              emissive={theme.palette.windowLit}
              emissiveIntensity={0.25 + atmosphere.streetlightIntensity * 1.4}
            />
          </instancedMesh>
        </>
      )}

      {/* Automated Vehicles */}
      {vehicleCount > 0 && (
        <instancedMesh
          ref={vehicleMeshRef}
          args={[vehicleGeo, undefined, vehicleCount]}
          castShadow
        >
          <meshStandardMaterial roughness={0.35} metalness={0.35} />
        </instancedMesh>
      )}

      {/* Waterway Boats */}
      {boatCount > 0 && (
        <instancedMesh
          ref={boatMeshRef}
          args={[boatGeo, undefined, boatCount]}
          castShadow
        >
          <meshStandardMaterial color="#FFFFFF" roughness={0.45} />
        </instancedMesh>
      )}

      {/* Plaza Pedestrians */}
      {pedestrianCount > 0 && (
        <instancedMesh ref={pedMeshRef} args={[pedGeo, undefined, pedestrianCount]}>
          <meshStandardMaterial roughness={0.7} />
        </instancedMesh>
      )}

      {/* Streak Energy Towers + Wind Turbines */}
      {city.energyTowers.map((tower, idx) => (
        <group key={tower.id} position={[tower.position.x, 0, tower.position.z]}>
          <mesh position={[0, tower.height / 2, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.58, tower.height, 8]} />
            <meshStandardMaterial
              color={theme.palette.accent}
              emissive={theme.palette.accent}
              emissiveIntensity={0.35 + tower.pulseIntensity * 0.45}
              metalness={0.5}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0, tower.height + 0.55, 0]}>
            <octahedronGeometry args={[0.58, 0]} />
            <meshStandardMaterial
              color={theme.palette.windowLit}
              emissive={theme.palette.windowLit}
              emissiveIntensity={0.85}
            />
          </mesh>
          {/* Rotating Energy Rotor */}
          <group
            ref={(el) => {
              turbineRefs.current[idx] = el;
            }}
            position={[0, tower.height * 0.72, 0.42]}
          >
            <mesh>
              <boxGeometry args={[1.6, 0.12, 0.06]} />
              <meshStandardMaterial color="#FFFFFF" />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <boxGeometry args={[1.6, 0.12, 0.06]} />
              <meshStandardMaterial color="#FFFFFF" />
            </mesh>
          </group>
        </group>
      ))}

      {/* Collectible Achievement Landmarks */}
      {customization.showDecorations &&
        city.landmarks.map((lm) => (
          <group key={lm.id} position={[lm.position.x, 0, lm.position.z]}>
            <mesh position={[0, 0.3, 0]} castShadow>
              <cylinderGeometry args={[0.7, 0.9, 0.6, 8]} />
              <meshStandardMaterial color={theme.palette.buildingSecondary} />
            </mesh>
            <mesh position={[0, 1.5, 0]} castShadow>
              <coneGeometry args={[0.45, 1.8, 6]} />
              <meshStandardMaterial color="#E7B86A" metalness={0.55} roughness={0.3} />
            </mesh>
          </group>
        ))}

      {/* Theme-Specific Cosmic Orbital Ring */}
      {theme.id === 'cosmic' && customization.showDecorations && (
        <mesh
          ref={orbitalRingRef}
          position={[0, 34, 0]}
          rotation={[Math.PI / 2.6, 0.25, 0]}
        >
          <torusGeometry args={[28, 0.16, 8, 64]} />
          <meshStandardMaterial
            color={theme.palette.accent}
            emissive={theme.palette.windowLit}
            emissiveIntensity={0.6}
          />
        </mesh>
      )}

      {/* Theme-Specific Medieval Watchtowers */}
      {theme.id === 'medieval' &&
        customization.showDecorations &&
        (
          [
            [-20, -20],
            [20, -20],
            [-20, 20],
            [20, 20],
          ] as const
        ).map(([wx, wz], idx) => (
          <group key={`watchtower-${idx}`} position={[wx, 0, wz]}>
            <mesh position={[0, 2.5, 0]} castShadow>
              <cylinderGeometry args={[1.1, 1.25, 5, 8]} />
              <meshStandardMaterial color={theme.palette.building} roughness={0.88} />
            </mesh>
            <mesh position={[0, 5.7, 0]} castShadow>
              <coneGeometry args={[1.4, 1.8, 8]} />
              <meshStandardMaterial color={theme.palette.accent} roughness={0.75} />
            </mesh>
          </group>
        ))}

      {/* Decorative Theme Trees */}
      {treePositions.map(([tx, tz], idx) => (
        <group key={idx} position={[tx, 0, tz]}>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.1, 0.14, 0.9, 5]} />
            <meshStandardMaterial color="#7C5E48" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.25, 0]} castShadow>
            {theme.environment.treeStyle === 'pine' ? (
              <coneGeometry args={[0.6, 1.4, 6]} />
            ) : theme.environment.treeStyle === 'voxel' ? (
              <boxGeometry args={[0.9, 0.9, 0.9]} />
            ) : (
              <icosahedronGeometry args={[0.62, 0]} />
            )}
            <meshStandardMaterial color={theme.palette.foliage} roughness={0.8} />
          </mesh>
        </group>
      ))}

      {/* Drifting Sky Clouds */}
      {cloudCount > 0 && atmosphere.starVisibility < 0.7 && (
        <group ref={cloudGroupRef}>
          {Array.from({ length: cloudCount }).map((_, idx) => {
            const a = (idx / cloudCount) * Math.PI * 2;
            const r = 34 + (idx % 2) * 18;
            return (
              <group key={idx} position={[Math.cos(a) * r, 36 + (idx % 3) * 3, Math.sin(a) * r]}>
                <mesh>
                  <boxGeometry args={[5.5, 1.1, 2.8]} />
                  <meshStandardMaterial
                    color="#FFFFFF"
                    transparent
                    opacity={0.72}
                    roughness={0.95}
                  />
                </mesh>
                <mesh position={[1.4, 0.55, 0]}>
                  <boxGeometry args={[3.2, 0.95, 2.2]} />
                  <meshStandardMaterial
                    color="#FFFFFF"
                    transparent
                    opacity={0.72}
                    roughness={0.95}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      )}

      {/* Weather Particle System */}
      {particleCount > 0 && (
        <points ref={pointsRef}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            size={weather === 'rain' ? 0.22 : weather === 'petals' ? 0.38 : 0.3}
            color={
              weather === 'petals'
                ? '#FFA8C5'
                : weather === 'rain'
                  ? '#8ECAE6'
                  : '#FFFFFF'
            }
            transparent
            opacity={0.8}
            sizeAttenuation
          />
        </points>
      )}
    </group>
  );
}
