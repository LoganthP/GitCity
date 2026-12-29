import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  buildBenchGeometry,
  buildBridgeGeometry,
  buildFountainGeometry,
  buildGuidewayGeometry,
  buildLampGeometry,
  buildLandmarkGeometry,
  buildLighthouseGeometry,
  buildQuayGeometry,
  buildSceneryVariants,
  buildStreakTowerGeometry,
  buildTreeGeometry,
  buildTurbineTowerGeometry,
  distanceToRect,
  rgb,
  type Rect,
  type QualitySettings,
  type SceneryLot,
  type TreeSpot,
} from '@gitcity/renderer-3d';
import type { CityCustomization, CityModel } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { CityWorld } from './cityWorld.js';
import { Instances, useOwnedGeometry, type InstanceSpot } from './Instances.js';
import { GUIDEWAY_HEIGHT, guidewayPath } from './guideway.js';

interface StreetSceneryProps {
  city: CityModel;
  world: CityWorld;
  theme: ThemeManifest;
  customization: CityCustomization;
  quality: QualitySettings;
}

export function StreetScenery({ city, world, theme, customization, quality }: StreetSceneryProps) {
  const { layout, materials, palette } = world;
  const { solid, solidDepth, sway, swayDepth } = materials;
  const decorated = customization.showDecorations;

  return (
    <group name="city-scenery">
      {decorated && <SurroundingBlocks world={world} theme={theme} quality={quality} />}
      {decorated && theme.environment.treeStyle !== 'none' && (
        <Trees
          spots={layout.trees}
          core={layout.core}
          style={theme.environment.treeStyle}
          detailed={quality.architecturalDetail}
          palette={palette.foliage}
          material={sway}
          depthMaterial={swayDepth}
        />
      )}
      {customization.showRoads && <StreetFurniture world={world} decorated={decorated} />}
      <Structures city={city} world={world} theme={theme} customization={customization} />
      {city.energyTowers.map((tower) => (
        <StreakTower key={tower.id} x={tower.position.x} z={tower.position.z} height={tower.height} theme={theme} material={solid} depth={solidDepth} />
      ))}
    </group>
  );
}

/** Neutral infill and skyline blocks: 14 modelled variants shared by every instance. */
function SurroundingBlocks({ world, theme, quality }: { world: CityWorld; theme: ThemeManifest; quality: QualitySettings }) {
  const { layout, materials } = world;
  const variants = useMemo(
    () => buildSceneryVariants(theme, quality.architecturalDetail),
    [theme, quality.architecturalDetail],
  );
  useEffect(() => () => variants.forEach((v) => v.geometry.dispose()), [variants]);

  const batches = useMemo(() => {
    const lists: InstanceSpot[][] = variants.map(() => []);
    const place = (lot: SceneryLot): void => {
      let best = 0;
      let bestD = Infinity;
      variants.forEach((v, i) => {
        const d = Math.abs(v.height - lot.height);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      // Neighbouring variants add variety without breaking the height profile.
      if (lot.seed > 0.66 && best > 0) best -= 1;
      const v = variants[best]!;
      const scale = lot.size / v.size;
      lists[best]!.push({
        x: lot.x,
        z: lot.z,
        yaw: (lot.turn * Math.PI) / 2,
        scale,
        scaleY: Math.min(1.35, Math.max(0.78, lot.height / v.height / scale)),
      });
    };
    layout.infill.forEach(place);
    layout.skyline.forEach(place);
    return lists;
  }, [layout, variants]);

  return (
    <group name="surrounding-blocks">
      {variants.map((v, i) => (
        <Instances
          key={i}
          name={`blocks-${i}`}
          geometry={v.geometry}
          material={materials.solid}
          depthMaterial={materials.solidDepth}
          spots={batches[i]!}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

interface TreesProps {
  spots: TreeSpot[];
  core: Rect;
  style: ThemeManifest['environment']['treeStyle'];
  detailed: boolean;
  palette: THREE.Color[];
  material: THREE.Material;
  depthMaterial: THREE.Material;
}

function Trees({ spots, core, style, detailed, palette, material, depthMaterial }: TreesProps) {
  const near = useOwnedGeometry(() => buildTreeGeometry(style, detailed ? 1 : 0, 0), [style, detailed]);
  const nearB = useOwnedGeometry(() => buildTreeGeometry(style, detailed ? 1 : 0, 1), [style, detailed]);
  const far = useOwnedGeometry(() => buildTreeGeometry(style, 0, 2), [style]);

  const [a, b, c, d] = useMemo(() => {
    const groups: [InstanceSpot[], InstanceSpot[], InstanceSpot[], InstanceSpot[]] = [[], [], [], []];
    // Light-emitting crystals are accents: far fewer of them, and dim.
    const crystal = style === 'crystal';
    spots.forEach((t, i) => {
      if (crystal && (t.role === 'forest' ? t.seed > 0.16 : t.seed > 0.5)) return;
      const tone = palette[Math.floor(t.seed * palette.length) % palette.length] ?? new THREE.Color('#4a7a3a');
      // Close-up models only where the camera can get close: the core and its verges.
      const slot = t.role === 'forest' ? 3 : distanceToRect(core, t.x, t.z) > 7 ? 2 : i % 2;
      groups[slot]!.push({
        x: t.x,
        y: t.y - 0.02,
        z: t.z,
        yaw: t.seed * 40,
        scale: t.scale,
        scaleY: 0.9 + ((t.seed * 7.3) % 1) * 0.35,
        color: tone.clone().multiplyScalar((0.86 + ((t.seed * 13.7) % 1) * 0.32) * (crystal ? (t.role === 'forest' ? 0.1 : 0.24) : 1)),
      });
    });
    return groups;
  }, [spots, palette, style, core]);

  return (
    <group name="trees">
      <Instances name="trees-a" geometry={near} material={material} depthMaterial={depthMaterial} spots={a} castShadow receiveShadow />
      <Instances name="trees-b" geometry={nearB} material={material} depthMaterial={depthMaterial} spots={b} castShadow receiveShadow />
      <Instances name="trees-outer" geometry={far} material={material} depthMaterial={depthMaterial} spots={c} castShadow receiveShadow />
      <Instances name="trees-forest" geometry={far} material={material} spots={d} />
    </group>
  );
}

function StreetFurniture({ world, decorated }: { world: CityWorld; decorated: boolean }) {
  const { layout, materials } = world;
  const lamp = useOwnedGeometry(buildLampGeometry, []);
  const bench = useOwnedGeometry(buildBenchGeometry, []);
  const lamps = useMemo(() => layout.lamps.map((l) => ({ x: l.x, z: l.z, yaw: l.yaw })), [layout]);
  const benches = useMemo(() => layout.benches.map((l) => ({ x: l.x, z: l.z, yaw: l.yaw })), [layout]);
  return (
    <>
      <Instances name="street-lamps" geometry={lamp} material={materials.solid} depthMaterial={materials.solidDepth} spots={lamps} castShadow />
      {decorated && <Instances name="benches" geometry={bench} material={materials.solid} spots={benches} receiveShadow />}
    </>
  );
}

function Structures({
  city,
  world,
  theme,
  customization,
}: {
  city: CityModel;
  world: CityWorld;
  theme: ThemeManifest;
  customization: CityCustomization;
}) {
  const { layout, materials } = world;
  const quay = useOwnedGeometry(() => buildQuayGeometry(layout.shorelines, theme), [layout, theme]);
  const fountain = useOwnedGeometry(() => buildFountainGeometry(theme), [theme]);
  const landmarks = useOwnedGeometry(() => buildLandmarkGeometry(city.landmarks, theme), [city.landmarks, theme]);
  const bridge = useOwnedGeometry(
    () => (layout.bridge ? buildBridgeGeometry(layout.bridge, theme) : new THREE.BufferGeometry()),
    [layout, theme],
  );
  const guideway = useOwnedGeometry(() => buildGuidewayGeometry(guidewayPath(layout), GUIDEWAY_HEIGHT, theme), [layout, theme]);
  const lighthouse = useOwnedGeometry(() => buildLighthouseGeometry(rgb(theme.palette.accent)), [theme]);
  const turbine = useOwnedGeometry(buildTurbineTowerGeometry, []);
  const turbines = useMemo(() => layout.turbines.map((t) => ({ ...t })), [layout]);
  const decorated = customization.showDecorations;
  const common = { material: materials.solid, customDepthMaterial: materials.solidDepth, castShadow: true, receiveShadow: true };
  return (
    <group name="structures">
      {layout.shorelines.length > 0 && <mesh name="quay" geometry={quay} material={materials.solid} receiveShadow />}
      <mesh name="fountain" geometry={fountain} {...common} />
      {decorated && city.landmarks.length > 0 && <mesh name="landmarks" geometry={landmarks} {...common} />}
      {customization.showRoads && layout.bridge && <mesh name="bridge" geometry={bridge} {...common} />}
      {customization.showRoads && <mesh name="guideway" geometry={guideway} {...common} />}
      {decorated && layout.lighthouse && (
        <mesh name="lighthouse" geometry={lighthouse} position={[layout.lighthouse.x, layout.lighthouse.y, layout.lighthouse.z]} {...common} />
      )}
      {decorated && <Instances name="wind-turbines" geometry={turbine} material={materials.solid} spots={turbines} />}
    </group>
  );
}

function StreakTower({ x, z, height, theme, material, depth }: { x: number; z: number; height: number; theme: ThemeManifest; material: THREE.Material; depth: THREE.Material }) {
  const geometry = useOwnedGeometry(() => buildStreakTowerGeometry(height, theme), [height, theme]);
  return <mesh name="streak-tower" position={[x, 0, z]} geometry={geometry} material={material} customDepthMaterial={depth} castShadow receiveShadow />;
}
