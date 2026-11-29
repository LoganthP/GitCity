import { useEffect, useMemo, useRef, useState } from 'react';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { SceneLabel } from './SceneLabel.js';
import * as THREE from 'three';
import { computeMonthMarkers, getLevelColor } from '@gitcity/renderer-svg';
import type { CalendarParkTile } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { ParkAnimationMode } from '../stores/cityStore.js';

interface CalendarPark3DProps {
  park: {
    origin: { x: number; z: number };
    width: number;
    depth: number;
    available: boolean;
    tiles: CalendarParkTile[];
  };
  theme: ThemeManifest;
  showLabels: boolean;
  showDecorations: boolean;
  selectedDate: string | null;
  animationsEnabled: boolean;
  parkAnimationMode: ParkAnimationMode;
  parkAnimationPlaying: boolean;
  parkAnimationSpeed: number;
  windowGlowFactor: number;
  onSelectTile: (tile: CalendarParkTile) => void;
}

export function CalendarPark3D({
  park,
  theme,
  showLabels,
  showDecorations,
  selectedDate,
  animationsEnabled,
  parkAnimationMode,
  parkAnimationPlaying,
  parkAnimationSpeed,
  windowGlowFactor,
  onSelectTile,
}: CalendarPark3DProps) {
  const tileMeshRef = useRef<THREE.InstancedMesh>(null);
  const capMeshRef = useRef<THREE.InstancedMesh>(null);
  const beaconMeshRef = useRef<THREE.InstancedMesh>(null);
  const treeCanopyRef = useRef<THREE.InstancedMesh>(null);
  const treeTrunkRef = useRef<THREE.InstancedMesh>(null);

  const [hoveredTile, setHoveredTile] = useState<CalendarParkTile | null>(null);
  const { invalidate } = useThree();

  const animClockRef = useRef(0);
  const yearLerpRef = useRef(0);

  // Shared reusable geometries
  const tileGeo = useMemo(() => new THREE.BoxGeometry(0.84, 1, 0.84), []);
  const capGeo = useMemo(() => new THREE.BoxGeometry(0.74, 0.08, 0.74), []);
  const beaconGeo = useMemo(() => new THREE.OctahedronGeometry(0.24, 0), []);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.08, 0.11, 0.75, 5), []);
  const canopyGeo = useMemo(() => {
    if (theme.environment.treeStyle === 'pine') return new THREE.ConeGeometry(0.45, 1.15, 6);
    if (theme.environment.treeStyle === 'voxel') return new THREE.BoxGeometry(0.7, 0.7, 0.7);
    return new THREE.IcosahedronGeometry(0.48, 0);
  }, [theme.environment.treeStyle]);

  useEffect(() => {
    return () => {
      tileGeo.dispose();
      capGeo.dispose();
      beaconGeo.dispose();
      trunkGeo.dispose();
      canopyGeo.dispose();
    };
  }, [tileGeo, capGeo, beaconGeo, trunkGeo, canopyGeo]);

  // Reset construction/year-transition animation smoothly when dataset or mode changes
  useEffect(() => {
    yearLerpRef.current = 0;
    if (parkAnimationMode === 'construction') {
      animClockRef.current = 0;
    }
    invalidate();
  }, [park.tiles, parkAnimationMode, invalidate]);

  const monthMarkers = useMemo(() => computeMonthMarkers(park.tiles), [park.tiles]);

  const monumentTiles = useMemo(
    () => park.tiles.filter((t) => t.hasMonument && t.count > 0),
    [park.tiles],
  );

  // Perimeter landscaped garden trees + stone lanterns placed cleanly around the park edge
  const borderTrees = useMemo(() => {
    if (!showDecorations || theme.environment.treeStyle === 'none') return [];
    const pts: Array<[number, number]> = [];
    const x0 = park.origin.x - 1.6;
    const x1 = park.origin.x + Math.max(24, park.width) + 0.8;
    const z0 = park.origin.z - 1.6;
    const z1 = park.origin.z + Math.max(7, park.depth) + 0.8;

    for (let i = 0; i <= 8; i += 1) {
      const tx = x0 + ((x1 - x0) * i) / 8;
      if (Math.abs(tx - (park.origin.x + park.width / 2)) > 2.2) {
        pts.push([tx, z0]);
      }
      pts.push([tx, z1]);
    }
    pts.push([x0, (z0 + z1) / 2], [x1, (z0 + z1) / 2]);
    return pts;
  }, [park.origin.x, park.origin.z, park.width, park.depth, showDecorations, theme.environment.treeStyle]);

  // Populate perimeter trees
  useEffect(() => {
    const trunks = treeTrunkRef.current;
    const canopies = treeCanopyRef.current;
    if (!trunks || !canopies || borderTrees.length === 0) return;
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);

    borderTrees.forEach(([tx, tz], i) => {
      pos.set(tx, 0.45, tz);
      mat.compose(pos, quat, scale);
      trunks.setMatrixAt(i, mat);

      const s = 0.85 + ((i * 37) % 10) * 0.03;
      pos.set(tx, 1.15, tz);
      scale.set(s, s, s);
      mat.compose(pos, quat, scale);
      canopies.setMatrixAt(i, mat);
    });
    trunks.count = borderTrees.length;
    canopies.count = borderTrees.length;
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
  }, [borderTrees]);

  // Apply tile colors when theme, tiles, or selection changes
  useEffect(() => {
    const mesh = tileMeshRef.current;
    const capMesh = capMeshRef.current;
    if (!mesh || !capMesh || park.tiles.length === 0) return;

    const color = new THREE.Color();
    const capColor = new THREE.Color();

    park.tiles.forEach((tile, idx) => {
      const isSelected = tile.date === selectedDate;
      const isHovered = hoveredTile?.date === tile.date;
      if (isSelected) {
        color.set('#E7B86A');
        capColor.set('#FFF1C9');
      } else if (isHovered) {
        color.set('#FFFFFF').lerp(new THREE.Color(theme.palette.accent), 0.45);
        capColor.set('#FFFFFF');
      } else {
        const hex = getLevelColor(theme, tile.level);
        color.set(hex);
        capColor.set(hex).lerp(new THREE.Color('#FFFFFF'), tile.count > 0 ? 0.24 : 0.08);
      }
      mesh.setColorAt(idx, color);
      capMesh.setColorAt(idx, capColor);
    });

    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (capMesh.instanceColor) capMesh.instanceColor.needsUpdate = true;
  }, [park.tiles, theme, selectedDate, hoveredTile]);

  // Reusable scratch math objects inside useFrame (zero GC churn)
  const scratch = useMemo(
    () => ({
      mat: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(),
      euler: new THREE.Euler(),
    }),
    [],
  );

  // Sync static tile geometry transforms & update on animation tick
  const updateParkTransforms = (t: number, yearFactor: number, animate: boolean) => {
    const mesh = tileMeshRef.current;
    const capMesh = capMeshRef.current;
    if (!mesh || !capMesh || park.tiles.length === 0) return;

    const { mat, pos, quat, scale, euler } = scratch;
    const maxW = Math.max(52, park.tiles.reduce((m, item) => Math.max(m, item.weekIndex), 52));

    for (let idx = 0; idx < park.tiles.length; idx += 1) {
      const tile = park.tiles[idx]!;
      let animScale = 1;
      let yLift = 0;

      if (animate && tile.count > 0) {
        const weekNorm = tile.weekIndex / maxW;
        if (parkAnimationMode === 'construction') {
          const progress = Math.max(0.06, Math.min(1, (t * 0.42 - weekNorm * 0.72) * 3.2));
          animScale = progress;
        } else if (parkAnimationMode === 'chronological') {
          const cycle = (t * 0.16) % 1;
          const dist = Math.abs(cycle - weekNorm);
          const wrapDist = Math.min(dist, 1 - dist);
          const spotlight = Math.max(0, 1 - wrapDist * 10);
          animScale = weekNorm <= cycle + 0.06 ? 1 + spotlight * 0.35 : 0.22;
          yLift = spotlight * 0.22;
        } else if (parkAnimationMode === 'wave') {
          const wave = Math.sin(t * 2.4 - tile.weekIndex * 0.26 - tile.weekday * 0.35);
          animScale = 1 + wave * 0.14;
          yLift = Math.max(0, wave) * 0.1;
        }
      }

      const h = Math.max(0.12, tile.height * animScale * yearFactor);
      const isActive = hoveredTile?.date === tile.date || selectedDate === tile.date;
      const hoverBoost = isActive ? 0.18 : 0;

      pos.set(tile.position.x, h / 2 + 0.14 + yLift + hoverBoost * 0.5, tile.position.z);
      quat.identity();
      scale.set(1, h, 1);
      mat.compose(pos, quat, scale);
      mesh.setMatrixAt(idx, mat);

      pos.set(tile.position.x, h + 0.18 + yLift + hoverBoost, tile.position.z);
      scale.set(1, 1, 1);
      mat.compose(pos, quat, scale);
      capMesh.setMatrixAt(idx, mat);
    }

    mesh.count = park.tiles.length;
    capMesh.count = park.tiles.length;
    mesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    capMesh.computeBoundingSphere();

    const beaconMesh = beaconMeshRef.current;
    if (beaconMesh && monumentTiles.length > 0) {
      for (let i = 0; i < monumentTiles.length; i += 1) {
        const tile = monumentTiles[i]!;
        const bob = animate ? Math.sin(t * 2.5 + i) * 0.16 : 0;
        pos.set(tile.position.x, tile.height * yearFactor + 0.72 + bob, tile.position.z);
        euler.set(0, animate ? t * 1.4 + i : 0, 0);
        quat.setFromEuler(euler);
        scale.set(1, 1, 1);
        mat.compose(pos, quat, scale);
        beaconMesh.setMatrixAt(i, mat);
      }
      beaconMesh.count = monumentTiles.length;
      beaconMesh.instanceMatrix.needsUpdate = true;
    }
  };

  useEffect(() => {
    updateParkTransforms(animClockRef.current, 1, false);
    yearLerpRef.current = 1;
  }, [park.tiles, selectedDate, hoveredTile, parkAnimationMode]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const shouldAnimate =
      animationsEnabled && parkAnimationPlaying && parkAnimationMode !== 'static';
    if (yearLerpRef.current < 1) {
      yearLerpRef.current = Math.min(1, yearLerpRef.current + delta * 3.5);
      updateParkTransforms(animClockRef.current, yearLerpRef.current, shouldAnimate);
      invalidate();
      return;
    }
    if (!shouldAnimate) return;
    animClockRef.current += delta * parkAnimationSpeed;
    updateParkTransforms(animClockRef.current, 1, true);
    invalidate();
  });

  if (!park.available || park.tiles.length === 0) {
    return (
      <group position={[park.origin.x + 12, 0.1, park.origin.z + 3]}>
        <mesh receiveShadow>
          <boxGeometry args={[24, 0.24, 7.5]} />
          <meshStandardMaterial color={theme.palette.parkBase} roughness={0.85} />
        </mesh>
        {showLabels && (
          <SceneLabel
            position={[0, 1.8, 0]}
            distanceFactor={42}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium glass-panel whitespace-nowrap"
            parts={[{ text: 'Calendar Park (GraphQL calendar unavailable)' }]}
          />
        )}
      </group>
    );
  }

  const parkW = Math.max(24, park.width);
  const parkD = Math.max(7, park.depth);
  const centerX = park.origin.x + parkW / 2 - 0.5;
  const centerZ = park.origin.z + parkD / 2 - 0.5;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const tile = park.tiles[e.instanceId];
    if (tile) onSelectTile(tile);
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const tile = park.tiles[e.instanceId];
    if (tile && tile.date !== hoveredTile?.date) {
      setHoveredTile(tile);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    if (hoveredTile) setHoveredTile(null);
    document.body.style.cursor = 'auto';
  };

  const activeTipTile =
    hoveredTile ?? (selectedDate ? park.tiles.find((t) => t.date === selectedDate) ?? null : null);

  return (
    <group name="contribution-calendar-park">
      {/* Stepped stone/terrace park plinth */}
      <mesh position={[centerX, 0.04, centerZ]} receiveShadow>
        <boxGeometry args={[parkW + 5.2, 0.12, parkD + 5.2]} />
        <meshStandardMaterial color={theme.palette.groundSecondary} roughness={0.9} />
      </mesh>
      <mesh position={[centerX, 0.11, centerZ]} receiveShadow>
        <boxGeometry args={[parkW + 3.4, 0.14, parkD + 3.4]} />
        <meshStandardMaterial color={theme.palette.parkBase} roughness={0.85} />
      </mesh>
      {/* Inner pedestrian promenade border */}
      <mesh position={[centerX, 0.12, centerZ]} receiveShadow>
        <boxGeometry args={[parkW + 1.4, 0.14, parkD + 1.4]} />
        <meshStandardMaterial color={theme.palette.roadMarking} roughness={0.78} opacity={0.45} />
      </mesh>

      {/* Miniature entry bridge on north side of the park */}
      <group position={[centerX, 0.18, park.origin.z - 2.3]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[3.4, 0.22, 2.2]} />
          <meshStandardMaterial color={theme.palette.buildingSecondary} roughness={0.7} />
        </mesh>
        <mesh position={[-1.55, 0.25, 0]} castShadow>
          <boxGeometry args={[0.18, 0.4, 2.2]} />
          <meshStandardMaterial color={theme.palette.accent} roughness={0.5} />
        </mesh>
        <mesh position={[1.55, 0.25, 0]} castShadow>
          <boxGeometry args={[0.18, 0.4, 2.2]} />
          <meshStandardMaterial color={theme.palette.accent} roughness={0.5} />
        </mesh>
      </group>

      {/* Main tile columns */}
      <instancedMesh
        ref={tileMeshRef}
        args={[tileGeo, undefined, park.tiles.length]}
        castShadow
        receiveShadow
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial
          roughness={0.48}
          metalness={0.14}
          emissive={theme.palette.accent}
          emissiveIntensity={0.08 + windowGlowFactor * 0.12}
        />
      </instancedMesh>

      {/* Architectural tile top plates */}
      <instancedMesh
        ref={capMeshRef}
        args={[capGeo, undefined, park.tiles.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial roughness={0.35} metalness={0.18} />
      </instancedMesh>

      {/* Milestone diamond beacons for peak contribution days */}
      {monumentTiles.length > 0 && (
        <instancedMesh
          ref={beaconMeshRef}
          args={[beaconGeo, undefined, monumentTiles.length]}
        >
          <meshStandardMaterial
            color="#E7B86A"
            emissive="#FFE18E"
            emissiveIntensity={0.6 + windowGlowFactor * 0.55}
            metalness={0.55}
            roughness={0.22}
          />
        </instancedMesh>
      )}

      {/* Perimeter garden trees */}
      {borderTrees.length > 0 && (
        <>
          <instancedMesh
            ref={treeTrunkRef}
            args={[trunkGeo, undefined, borderTrees.length]}
          >
            <meshStandardMaterial color="#7C5E48" roughness={0.9} />
          </instancedMesh>
          <instancedMesh
            ref={treeCanopyRef}
            args={[canopyGeo, undefined, borderTrees.length]}
            castShadow
          >
            <meshStandardMaterial color={theme.palette.foliage} roughness={0.78} />
          </instancedMesh>
        </>
      )}

      {/* Floating Month Labels along park rim */}
      {showLabels &&
        monthMarkers.map((m) => (
          <SceneLabel
            key={`${m.label}-${m.weekIndex}`}
            position={[park.origin.x + m.weekIndex * 1.05, 0.55, park.origin.z - 1.25]}
            distanceFactor={44}
            className="px-1.5 py-0.5 rounded text-[9px] font-mono-stat font-semibold glass-panel opacity-90 whitespace-nowrap"
            parts={[{ text: m.label }]}
          />
        ))}

      {/* Hovered or Selected Tile Tooltip */}
      {activeTipTile && (
        <SceneLabel
          position={[
            activeTipTile.position.x,
            activeTipTile.height + 1.35,
            activeTipTile.position.z,
          ]}
          distanceFactor={30}
          className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium glass-panel whitespace-nowrap shadow-lg"
          parts={[
            { text: activeTipTile.date, className: 'font-mono-stat font-bold' },
            { text: '·', className: 'mx-1.5 opacity-50' },
            {
              text: `${activeTipTile.count} ${activeTipTile.count === 1 ? 'contribution' : 'contributions'}`,
              className: 'font-semibold text-[var(--accent-primary)]',
            },
          ]}
        />
      )}

      {showLabels && (
        <SceneLabel
          position={[centerX, 4.4, park.origin.z - 2.6]}
          distanceFactor={48}
          className="px-3 py-1 rounded-full text-[11px] font-semibold glass-panel whitespace-nowrap"
          parts={[{ text: 'Contribution Calendar Park' }]}
        />
      )}
    </group>
  );
}
