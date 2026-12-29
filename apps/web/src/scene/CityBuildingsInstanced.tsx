import { useEffect, useMemo, useRef } from 'react';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  addRepositoryBuilding,
  buildCraneJibGeometry,
  buildCraneMastGeometry,
  buildStarGeometry,
  BuildingStateTexture,
  GeometryBuilder,
  silhouetteIndex,
  type QualitySettings,
} from '@gitcity/renderer-3d';
import { SceneLabel } from './SceneLabel.js';
import type { CityBuilding, CityCustomization } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { CityWorld } from './cityWorld.js';
import { Instances, useOwnedGeometry } from './Instances.js';

interface CityBuildingsInstancedProps {
  buildings: CityBuilding[];
  world: CityWorld;
  theme: ThemeManifest;
  quality: QualitySettings;
  styleOverride: CityCustomization['buildingStyleOverride'];
  selectedBuildingId: string | null;
  hoveredBuildingId: string | null;
  showLabels: boolean;
  showDecorations: boolean;
  timelineCutoffIso?: string | null;
  animationsEnabled: boolean;
  buildingLightsEnabled: boolean;
  onSelectBuilding: (building: CityBuilding) => void;
  onHoverBuilding: (id: string | null) => void;
}

const GROWTH = 0;
const HIGHLIGHT = 1;
const OCCUPANCY = 2;

/**
 * Repository buildings. Every building has its own generated model; models are merged into one
 * massing batch and one close-detail batch per district, so a 350-repo city is still only a few
 * dozen draw calls. Picking uses an invisible InstancedMesh of simple boxes.
 */
export function CityBuildingsInstanced({
  buildings,
  world,
  theme,
  quality,
  styleOverride,
  selectedBuildingId,
  hoveredBuildingId,
  showLabels,
  showDecorations,
  timelineCutoffIso,
  animationsEnabled,
  buildingLightsEnabled,
  onSelectBuilding,
  onHoverBuilding,
}: CityBuildingsInstancedProps) {
  const invalidate = useThree((s) => s.invalidate);
  const { uniforms, materials } = world;

  // --- Geometry -------------------------------------------------------------------------------
  const batches = useMemo(() => {
    const byDistrict = new Map<string, Array<{ building: CityBuilding; row: number }>>();
    buildings.forEach((building, row) => {
      const list = byDistrict.get(building.districtId);
      if (list) list.push({ building, row });
      else byDistrict.set(building.districtId, [{ building, row }]);
    });
    // Very large profiles keep the massing but skip balconies and rooftop plant.
    const withDetail = quality.architecturalDetail && buildings.length <= 260;
    return [...byDistrict.entries()].map(([id, list]) => {
      const main = new GeometryBuilder();
      const detail = withDetail ? new GeometryBuilder() : null;
      list.forEach(({ building, row }, index) => {
        addRepositoryBuilding(building, row, main, detail, {
          theme,
          styleOverride,
          withDetail,
          showDecorations,
          silhouette: silhouetteIndex(building.districtId, index),
        });
      });
      const massing = main.build();
      const close = detail && detail.vertexCount > 0 ? detail.build() : null;
      return { id, massing, close, center: massing.boundingSphere!.center.clone(), radius: massing.boundingSphere!.radius };
    });
  }, [buildings, theme, styleOverride, quality.architecturalDetail, showDecorations]);

  useEffect(
    () => () => {
      for (const b of batches) {
        b.massing.dispose();
        b.close?.dispose();
      }
    },
    [batches],
  );

  // --- Per-building state ---------------------------------------------------------------------
  const state = useMemo(() => {
    const s = new BuildingStateTexture(buildings.length);
    buildings.forEach((b, row) => {
      s.set(row, OCCUPANCY, b.isArchived ? 0.06 : 0.3 + b.illuminationLevel * 0.42);
      s.set(row, GROWTH, 0);
    });
    return s;
  }, [buildings]);

  // Buildings already standing keep their height when data is refreshed in the background.
  const grown = useRef(new Map<string, number>());
  useEffect(() => {
    uniforms.uState.value = state.texture;
    buildings.forEach((b, row) => state.set(row, GROWTH, grown.current.get(b.id) ?? 0));
    active.current = true;
    invalidate();
    return () => {
      if (uniforms.uState.value === state.texture) uniforms.uState.value = null;
      state.dispose();
    };
  }, [state, buildings, uniforms, invalidate]);

  const active = useRef(true);
  const delay = useRef(new Float32Array(0));
  useEffect(() => {
    // Construction ripples outwards from the plaza.
    delay.current = Float32Array.from(buildings, (b) => (grown.current.has(b.id) ? 0 : 0.25 + Math.hypot(b.position.x, b.position.z) * 0.022));
  }, [buildings]);

  const visible = useMemo(() => {
    if (!timelineCutoffIso) return buildings;
    return buildings.filter((b) => b.metrics.createdAt <= timelineCutoffIso);
  }, [buildings, timelineCutoffIso]);
  const visibleIds = useMemo(() => new Set(visible.map((b) => b.id)), [visible]);

  useEffect(() => {
    active.current = true;
    invalidate();
  }, [visibleIds, selectedBuildingId, hoveredBuildingId, invalidate]);

  useEffect(() => {
    uniforms.uBuildingLights.value = buildingLightsEnabled ? 1 : 0.02;
    invalidate();
  }, [uniforms, buildingLightsEnabled, invalidate]);

  const detailRefs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame(({ camera }, rawDelta) => {
    // Level of detail with hysteresis so meshes do not flicker at the boundary.
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
    batches.forEach((b, i) => {
      const mesh = detailRefs.current[i];
      if (!mesh) return;
      const distance = ortho ? 0 : camera.position.distanceTo(b.center) - b.radius;
      mesh.visible = distance < quality.lodDistance * (mesh.visible ? 1.06 : 1);
    });

    if (!active.current) return;
    const delta = Math.min(rawDelta, 0.06);
    let busy = false;
    for (let row = 0; row < buildings.length; row += 1) {
      const b = buildings[row]!;
      const goal = visibleIds.has(b.id) ? 1 : 0;
      let growth = state.get(row, GROWTH);
      if (growth !== goal) {
        if (!animationsEnabled) growth = goal;
        else if (goal === 1 && delay.current[row]! > 0) {
          delay.current[row]! -= delta;
          busy = true;
        } else {
          // Critically damped rise; quick, decisive settle.
          growth += (goal - growth) * (1 - Math.exp(-delta * (goal ? 3.4 : 6)));
          if (Math.abs(goal - growth) < 0.003) growth = goal;
          else busy = true;
        }
        state.set(row, GROWTH, growth);
        grown.current.set(b.id, growth);
      }
      const wanted = b.id === selectedBuildingId ? 1 : b.id === hoveredBuildingId ? 0.55 : 0;
      const glow = state.get(row, HIGHLIGHT);
      if (glow !== wanted) {
        const next = animationsEnabled ? glow + (wanted - glow) * (1 - Math.exp(-delta * 9)) : wanted;
        const done = Math.abs(wanted - next) < 0.01;
        state.set(row, HIGHLIGHT, done ? wanted : next);
        if (!done) busy = true;
      }
    }
    const focus = selectedBuildingId && visibleIds.has(selectedBuildingId) ? 1 : 0;
    const f = uniforms.uFocus.value;
    const nextFocus = animationsEnabled ? f + (focus - f) * (1 - Math.exp(-delta * 4)) : focus;
    uniforms.uFocus.value = Math.abs(focus - nextFocus) < 0.01 ? focus : nextFocus;
    if (uniforms.uFocus.value !== focus) busy = true;
    active.current = busy;
    if (busy) invalidate();
  });

  // --- Picking --------------------------------------------------------------------------------
  const pickRef = useRef<THREE.InstancedMesh>(null);
  const pickGeometry = useOwnedGeometry(() => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), []);
  useEffect(() => {
    const mesh = pickRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    visible.forEach((b, i) => {
      m.makeScale(b.footprint.width * 1.06, b.height, b.footprint.depth * 1.06);
      m.setPosition(b.position.x, 0, b.position.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = visible.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [visible]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // A drag that ends over a tower is camera work, not a selection.
    if (e.delta > 6 || e.instanceId === undefined) return;
    const building = visible[e.instanceId];
    if (building) onSelectBuilding(building);
  };
  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const building = visible[e.instanceId];
    if (building && building.id !== hoveredBuildingId) {
      onHoverBuilding(building.id);
      document.body.style.cursor = 'pointer';
    }
  };
  const handlePointerOut = () => {
    onHoverBuilding(null);
    document.body.style.cursor = 'auto';
  };

  const activeBuilding = useMemo(
    () => visible.find((b) => b.id === (selectedBuildingId ?? hoveredBuildingId)) ?? null,
    [visible, selectedBuildingId, hoveredBuildingId],
  );

  return (
    <group name="city-buildings">
      {batches.map((b, i) => (
        <group key={b.id} name={`district-${b.id}`}>
          <mesh
            name="massing"
            geometry={b.massing}
            material={materials.solid}
            customDepthMaterial={materials.solidDepth}
            castShadow
            receiveShadow
          />
          {b.close && (
            <mesh
              ref={(el) => {
                detailRefs.current[i] = el;
              }}
              name="architectural-detail"
              geometry={b.close}
              material={materials.solid}
              customDepthMaterial={materials.solidDepth}
              castShadow
              receiveShadow
            />
          )}
        </group>
      ))}

      {/* Invisible pick proxies: raycasts test boxes, never the detailed models. */}
      <instancedMesh
        key={`pick-${buildings.length}`}
        ref={pickRef}
        args={[pickGeometry, undefined, Math.max(1, buildings.length)]}
        visible={false}
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshBasicMaterial />
      </instancedMesh>

      {showDecorations && <StarMonuments buildings={visible} animate={animationsEnabled} night={uniforms.uNight} />}
      {showDecorations && <TowerCranes buildings={visible} world={world} animate={animationsEnabled} />}

      {activeBuilding && (
        <SelectionMarker
          building={activeBuilding}
          selected={activeBuilding.id === selectedBuildingId}
          showLabels={showLabels}
          time={uniforms.uTime}
        />
      )}
    </group>
  );
}

/** Rotating gold stars; size follows the 10 / 100 / 1,000 star tiers. */
function StarMonuments({ buildings, animate, night }: { buildings: CityBuilding[]; animate: boolean; night: THREE.IUniform<number> }) {
  const starred = useMemo(() => buildings.filter((b) => b.hasStarMonument), [buildings]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const geometry = useOwnedGeometry(buildStarGeometry, []);
  const angle = useRef(0);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => ({ q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), []);
  const update = (): void => {
    const mesh = ref.current;
    if (!mesh) return;
    starred.forEach((b, i) => {
      const k = 0.85 + b.starMonumentTier * 0.34;
      q.p.set(b.position.x, b.height + 1.5 + k * 0.55 + Math.sin(angle.current * 1.4 + i) * 0.08, b.position.z);
      q.q.setFromAxisAngle(q.up, angle.current + i * 0.8);
      mesh.setMatrixAt(i, m.compose(q.p, q.q, q.s.setScalar(k)));
    });
    mesh.count = starred.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };
  useEffect(update, [starred]);
  useFrame((_, delta) => {
    if (material.current) material.current.emissiveIntensity = 0.18 + night.value * 1.15;
    if (!animate) return;
    angle.current += Math.min(delta, 0.08) * 0.55;
    update();
  });
  if (starred.length === 0) return null;
  return (
    <instancedMesh key={starred.length} ref={ref} args={[geometry, undefined, starred.length]} castShadow>
      <meshStandardMaterial ref={material} color="#f0b542" emissive="#ffb53c" metalness={0.9} roughness={0.22} />
    </instancedMesh>
  );
}

/** Tower cranes mark repositories with pull-request activity; the jibs slew independently. */
function TowerCranes({ buildings, world, animate }: { buildings: CityBuilding[]; world: CityWorld; animate: boolean }) {
  const sites = useMemo(
    () =>
      buildings
        .filter((b) => b.hasConstructionActivity)
        .slice(0, 60)
        .map((b) => ({
          x: b.position.x + b.footprint.width / 2 + 0.34,
          z: b.position.z - b.footprint.depth / 2 - 0.34,
          height: b.height + 1.6,
        })),
    [buildings],
  );
  const mast = useOwnedGeometry(buildCraneMastGeometry, []);
  const jib = useOwnedGeometry(buildCraneJibGeometry, []);
  const masts = useMemo(() => sites.map((s) => ({ x: s.x, z: s.z, scaleY: s.height })), [sites]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const clock = useRef(0);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const update = (): void => {
    const mesh = ref.current;
    if (!mesh) return;
    sites.forEach((s, i) => {
      // Slew, pause, slew back: eased sweeps rather than a constant spin.
      const phase = clock.current * 0.16 + i * 1.7;
      const sweep = Math.sin(phase) + 0.28 * Math.sin(phase * 3);
      m.makeRotationY(i * 2.1 + sweep * 1.25);
      m.setPosition(s.x, s.height, s.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = sites.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };
  useEffect(update, [sites]);
  useFrame((_, delta) => {
    if (!animate || sites.length === 0) return;
    clock.current += Math.min(delta, 0.08);
    update();
  });
  if (sites.length === 0) return null;
  return (
    <>
      <Instances name="crane-masts" geometry={mast} material={world.materials.solid} depthMaterial={world.materials.solidDepth} spots={masts} castShadow />
      <instancedMesh
        key={sites.length}
        ref={ref}
        args={[jib, world.materials.solid, sites.length]}
        customDepthMaterial={world.materials.solidDepth}
        castShadow
      />
    </>
  );
}

const MARKER_VERT = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const MARKER_FRAG = `varying vec2 vP; uniform float uTime, uStrength; uniform vec2 uHalf;
void main(){
  vec2 q = abs(vP) - uHalf; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
  float line = smoothstep(.07, .02, abs(d - .32));
  float corner = step(uHalf.x * .45, abs(vP.x)) * step(uHalf.y * .45, abs(vP.y));
  float pulse = fract(uTime * .45); float wave = smoothstep(.16, .0, abs(d - .3 - pulse * 1.9)) * (1. - pulse);
  float glow = exp(-max(d, 0.) * 2.4) * step(0., d) * .28;
  float a = (line * (.35 + .65 * corner) + wave * .5 + glow) * uStrength;
  gl_FragColor = vec4(vec3(1., .74, .36) * (1. + line * .9), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Ground reticle and name plate for the hovered or selected repository. */
function SelectionMarker({ building, selected, showLabels, time }: { building: CityBuilding; selected: boolean; showLabels: boolean; time: THREE.IUniform<number> }) {
  const { width, depth } = building.footprint;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        name: 'selection-marker',
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: time, uStrength: { value: 1 }, uHalf: { value: new THREE.Vector2(1, 1) } },
        vertexShader: MARKER_VERT,
        fragmentShader: MARKER_FRAG,
      }),
    [time],
  );
  useEffect(() => () => material.dispose(), [material]);
  material.uniforms.uStrength!.value = selected ? 1 : 0.55;
  (material.uniforms.uHalf!.value as THREE.Vector2).set(width / 2, depth / 2);
  return (
    <group position={[building.position.x, 0.09, building.position.z]}>
      <mesh key={building.id} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={3} userData={{ glbExclude: true }}>
        <planeGeometry args={[width + 6, depth + 6]} />
      </mesh>
      {showLabels && (
        <SceneLabel
          position={[0, building.height + (building.hasStarMonument ? 4 : 2.4), 0]}
          distanceFactor={32}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap glass-panel"
          parts={[
            { text: building.name },
            ...(building.metrics.stars > 0
              ? [{ text: `★ ${building.metrics.stars}`, className: 'ml-1.5 font-mono-stat text-amber-500' }]
              : []),
          ]}
        />
      )}
    </group>
  );
}
