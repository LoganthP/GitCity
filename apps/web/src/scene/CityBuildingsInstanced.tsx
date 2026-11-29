import { useEffect, useMemo, useRef } from 'react';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  computeBuildingInstanceTransform,
  getBuildingFacadeTextures,
} from '@gitcity/renderer-3d';
import { SceneLabel } from './SceneLabel.js';
import type { CityBuilding } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';

interface CityBuildingsInstancedProps {
  buildings: CityBuilding[];
  theme: ThemeManifest;
  selectedBuildingId: string | null;
  hoveredBuildingId: string | null;
  showLabels: boolean;
  showDecorations: boolean;
  timelineCutoffIso?: string | null;
  animationsEnabled: boolean;
  buildingLightsEnabled: boolean;
  windowGlowFactor: number;
  onSelectBuilding: (building: CityBuilding) => void;
  onHoverBuilding: (id: string | null) => void;
}

export function CityBuildingsInstanced({
  buildings,
  theme,
  selectedBuildingId,
  hoveredBuildingId,
  showLabels,
  showDecorations,
  timelineCutoffIso,
  animationsEnabled,
  buildingLightsEnabled,
  windowGlowFactor,
  onSelectBuilding,
  onHoverBuilding,
}: CityBuildingsInstancedProps) {
  const podiumMeshRef = useRef<THREE.InstancedMesh>(null);
  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const upperTierMeshRef = useRef<THREE.InstancedMesh>(null);
  const roofMeshRef = useRef<THREE.InstancedMesh>(null);
  const roofGardenMeshRef = useRef<THREE.InstancedMesh>(null);
  const starMeshRef = useRef<THREE.InstancedMesh>(null);
  const beaconMeshRef = useRef<THREE.InstancedMesh>(null);
  const craneGroupRefs = useRef<Array<THREE.Group | null>>([]);

  const visibleBuildings = useMemo(() => {
    if (!timelineCutoffIso) return buildings;
    return buildings.filter((b) => b.metrics.createdAt <= timelineCutoffIso);
  }, [buildings, timelineCutoffIso]);

  const tallBuildings = useMemo(
    () => visibleBuildings.filter((b) => b.height >= 5.5),
    [visibleBuildings],
  );

  const gardenBuildings = useMemo(
    () =>
      showDecorations
        ? visibleBuildings.filter(
            (b, i) =>
              !b.isArchived &&
              (b.hasRoofGarden || (i % 3 === 0 && (theme.id === 'emerald' || theme.id === 'tropical'))),
          )
        : [],
    [visibleBuildings, showDecorations, theme.id],
  );

  const starBuildings = useMemo(
    () => (showDecorations ? visibleBuildings.filter((b) => b.hasStarMonument) : []),
    [visibleBuildings, showDecorations],
  );

  const litBuildings = useMemo(
    () =>
      showDecorations
        ? visibleBuildings.filter((b) => b.illuminationLevel >= 0.75 && b.height >= 6)
        : [],
    [visibleBuildings, showDecorations],
  );

  const facadeTextures = useMemo(() => getBuildingFacadeTextures(theme), [theme]);

  // Shared reusable geometries
  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const podiumGeo = useMemo(() => new THREE.BoxGeometry(1.12, 0.52, 1.12), []);
  const roofGardenGeo = useMemo(() => new THREE.BoxGeometry(0.68, 0.14, 0.68), []);
  const roofGeo = useMemo(() => {
    const sv = theme.buildingDefaults.styleVariant;
    if (sv === 'dome_habitat') {
      return new THREE.SphereGeometry(0.48, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2);
    }
    if (sv === 'pagoda_spire' || sv === 'castle_keep' || sv === 'alpine_chalet') {
      return new THREE.ConeGeometry(0.72, 0.95, 4);
    }
    if (sv === 'coastal_villa') {
      return new THREE.ConeGeometry(0.7, 0.55, 4);
    }
    return new THREE.BoxGeometry(0.72, 0.36, 0.72);
  }, [theme.buildingDefaults.styleVariant]);

  const starGeo = useMemo(() => new THREE.OctahedronGeometry(0.42, 0), []);
  const beaconGeo = useMemo(() => new THREE.SphereGeometry(0.14, 8, 8), []);

  useEffect(() => {
    return () => {
      boxGeo.dispose();
      podiumGeo.dispose();
      roofGardenGeo.dispose();
      roofGeo.dispose();
      starGeo.dispose();
      beaconGeo.dispose();
    };
  }, [boxGeo, podiumGeo, roofGardenGeo, roofGeo, starGeo, beaconGeo]);

  // Update InstancedMesh transforms & colors in batched passes
  useEffect(() => {
    const podiumMesh = podiumMeshRef.current;
    const bodyMesh = bodyMeshRef.current;
    const roofMesh = roofMeshRef.current;
    if (!podiumMesh || !bodyMesh || !roofMesh) return;

    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    const sv = theme.buildingDefaults.styleVariant;
    const pitchedRoof =
      sv === 'pagoda_spire' ||
      sv === 'castle_keep' ||
      sv === 'alpine_chalet' ||
      sv === 'coastal_villa';

    visibleBuildings.forEach((b, index) => {
      const isSelected = b.id === selectedBuildingId;
      const isHovered = b.id === hoveredBuildingId;

      // Ground podium plinth
      pos.set(b.position.x, 0.26, b.position.z);
      quat.identity();
      scale.set(b.footprint.width, 1, b.footprint.depth);
      matrix.compose(pos, quat, scale);
      podiumMesh.setMatrixAt(index, matrix);
      podiumMesh.setColorAt(
        index,
        color.set(isSelected ? '#E7B86A' : theme.palette.groundSecondary),
      );

      // Main building tower
      computeBuildingInstanceTransform(b, 1, matrix);
      bodyMesh.setMatrixAt(index, matrix);

      if (isSelected) {
        color.set('#E7B86A');
      } else if (isHovered) {
        color.set(theme.palette.accent).lerp(new THREE.Color('#FFFFFF'), 0.28);
      } else if (!b.activityDataAvailable) {
        color.set('#96A5A2');
      } else if (b.isArchived) {
        color.set('#7E8B89');
      } else if (theme.id === 'minimalist' || theme.id === 'blueprint') {
        color.set(theme.palette.building).lerp(new THREE.Color(b.color), 0.28);
      } else {
        color.set(b.color || theme.palette.building);
      }
      bodyMesh.setColorAt(index, color);

      // Theme-specific rooftop architecture
      const roofY = b.height + (b.height >= 5.5 ? 0.42 : 0.2);
      pos.set(b.position.x, roofY, b.position.z);
      if (pitchedRoof) {
        quat.setFromEuler(new THREE.Euler(0, Math.PI / 4, 0));
      } else {
        quat.identity();
      }
      const roofScaleW = b.height >= 5.5 ? b.footprint.width * 0.78 : b.footprint.width;
      const roofScaleD = b.height >= 5.5 ? b.footprint.depth * 0.78 : b.footprint.depth;
      scale.set(
        roofScaleW,
        Math.max(0.45, roofScaleW * (sv === 'pagoda_spire' || sv === 'alpine_chalet' ? 0.52 : 0.38)),
        roofScaleD,
      );
      matrix.compose(pos, quat, scale);
      roofMesh.setMatrixAt(index, matrix);

      const roofCol =
        sv === 'alpine_chalet'
          ? '#F8FBFF'
          : sv === 'pagoda_spire'
            ? theme.palette.accent
            : b.isArchived
              ? '#6C7876'
              : theme.palette.buildingSecondary;
      roofMesh.setColorAt(index, color.set(roofCol));
    });

    podiumMesh.count = visibleBuildings.length;
    bodyMesh.count = visibleBuildings.length;
    roofMesh.count = visibleBuildings.length;
    podiumMesh.instanceMatrix.needsUpdate = true;
    bodyMesh.instanceMatrix.needsUpdate = true;
    roofMesh.instanceMatrix.needsUpdate = true;
    if (podiumMesh.instanceColor) podiumMesh.instanceColor.needsUpdate = true;
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (roofMesh.instanceColor) roofMesh.instanceColor.needsUpdate = true;
    podiumMesh.computeBoundingSphere();
    bodyMesh.computeBoundingSphere();
    roofMesh.computeBoundingSphere();
  }, [visibleBuildings, selectedBuildingId, hoveredBuildingId, theme]);

  // Stepped upper architectural setback tier for taller skyscrapers & towers
  useEffect(() => {
    const tierMesh = upperTierMeshRef.current;
    if (!tierMesh) return;
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();

    tallBuildings.forEach((b, index) => {
      const tierH = Math.max(1.1, b.height * 0.24);
      pos.set(b.position.x, b.height - tierH * 0.15 + 0.1, b.position.z);
      quat.identity();
      scale.set(b.footprint.width * 0.74, tierH, b.footprint.depth * 0.74);
      matrix.compose(pos, quat, scale);
      tierMesh.setMatrixAt(index, matrix);

      color.set(b.isArchived ? '#788482' : b.color || theme.palette.building)
        .lerp(new THREE.Color(theme.palette.buildingSecondary), 0.32);
      tierMesh.setColorAt(index, color);
    });

    tierMesh.count = tallBuildings.length;
    tierMesh.instanceMatrix.needsUpdate = true;
    if (tierMesh.instanceColor) tierMesh.instanceColor.needsUpdate = true;
    tierMesh.computeBoundingSphere();
  }, [tallBuildings, theme]);

  // Rooftop gardens for eco/tropical buildings
  useEffect(() => {
    const gardenMesh = roofGardenMeshRef.current;
    if (!gardenMesh) return;
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    gardenBuildings.forEach((b, index) => {
      pos.set(b.position.x, b.height + 0.45, b.position.z);
      quat.identity();
      scale.set(b.footprint.width * 0.7, 1, b.footprint.depth * 0.7);
      matrix.compose(pos, quat, scale);
      gardenMesh.setMatrixAt(index, matrix);
    });

    gardenMesh.count = gardenBuildings.length;
    gardenMesh.instanceMatrix.needsUpdate = true;
    gardenMesh.computeBoundingSphere();
  }, [gardenBuildings]);

  useEffect(() => {
    const starMesh = starMeshRef.current;
    if (!starMesh) return;
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    starBuildings.forEach((b, index) => {
      const s = 0.65 + b.starMonumentTier * 0.25;
      pos.set(b.position.x, b.height + 1.45, b.position.z);
      quat.identity();
      scale.set(s, s, s);
      matrix.compose(pos, quat, scale);
      starMesh.setMatrixAt(index, matrix);
    });

    starMesh.count = starBuildings.length;
    starMesh.instanceMatrix.needsUpdate = true;
    starMesh.computeBoundingSphere();
  }, [starBuildings]);

  useEffect(() => {
    const beaconMesh = beaconMeshRef.current;
    if (!beaconMesh) return;
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);

    litBuildings.forEach((b, index) => {
      pos.set(b.position.x, b.height + 1.05, b.position.z);
      matrix.compose(pos, quat, scale);
      beaconMesh.setMatrixAt(index, matrix);
    });

    beaconMesh.count = litBuildings.length;
    beaconMesh.instanceMatrix.needsUpdate = true;
    beaconMesh.computeBoundingSphere();
  }, [litBuildings]);

  // Animate PR construction cranes & active rooftop star monuments gently
  useFrame((state, delta) => {
    if (!animationsEnabled) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < craneGroupRefs.current.length; i += 1) {
      const grp = craneGroupRefs.current[i];
      if (grp) {
        grp.rotation.y = Math.sin(t * 0.45 + i * 1.1) * 0.55;
      }
    }
    if (beaconMeshRef.current && buildingLightsEnabled && litBuildings.length > 0) {
      const mat = beaconMeshRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity =
        (0.5 + 0.45 * Math.sin(t * 2.6)) * (0.35 + windowGlowFactor * 0.85);
    }
    void delta;
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const building = visibleBuildings[e.instanceId];
    if (building) {
      onSelectBuilding(building);
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const building = visibleBuildings[e.instanceId];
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
    () =>
      visibleBuildings.find((b) => b.id === (selectedBuildingId ?? hoveredBuildingId)) ?? null,
    [visibleBuildings, selectedBuildingId, hoveredBuildingId],
  );

  // Satellite structures, antennas & PR cranes (bounded for FPS)
  const featuredDetails = useMemo(
    () =>
      showDecorations
        ? visibleBuildings
            .filter(
              (b) =>
                b.id === selectedBuildingId ||
                b.satelliteCount > 0 ||
                b.hasConstructionActivity ||
                b.hasInfrastructurePylon ||
                b.height >= 12,
            )
            .slice(0, 60)
        : [],
    [visibleBuildings, selectedBuildingId, showDecorations],
  );

  const effectiveEmissiveIntensity = buildingLightsEnabled
    ? theme.buildingDefaults.emissiveIntensity * (0.25 + windowGlowFactor * 1.15)
    : 0.03;

  return (
    <group name="city-buildings">
      {/* Ground Foundation Plinths */}
      <instancedMesh
        ref={podiumMeshRef}
        args={[podiumGeo, undefined, Math.max(1, buildings.length)]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial roughness={0.82} metalness={0.08} />
      </instancedMesh>

      {/* Main Architectural Towers with Procedural Facade Textures */}
      <instancedMesh
        ref={bodyMeshRef}
        args={[boxGeo, undefined, Math.max(1, buildings.length)]}
        castShadow
        receiveShadow
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial
          map={facadeTextures?.map ?? null}
          emissiveMap={facadeTextures?.emissiveMap ?? null}
          emissive={buildingLightsEnabled ? theme.palette.windowLit : '#000000'}
          emissiveIntensity={effectiveEmissiveIntensity}
          metalness={theme.buildingDefaults.metalness}
          roughness={theme.buildingDefaults.roughness}
          wireframe={theme.buildingDefaults.wireframe}
          flatShading={theme.buildingDefaults.flatShading}
        />
      </instancedMesh>

      {/* Upper Setback Tiers on Tall Buildings */}
      {tallBuildings.length > 0 && (
        <instancedMesh
          ref={upperTierMeshRef}
          args={[boxGeo, undefined, Math.max(1, tallBuildings.length)]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={facadeTextures?.map ?? null}
            emissiveMap={facadeTextures?.emissiveMap ?? null}
            emissive={buildingLightsEnabled ? theme.palette.windowLit : '#000000'}
            emissiveIntensity={effectiveEmissiveIntensity}
            metalness={theme.buildingDefaults.metalness}
            roughness={theme.buildingDefaults.roughness}
            wireframe={theme.buildingDefaults.wireframe}
            flatShading={theme.buildingDefaults.flatShading}
          />
        </instancedMesh>
      )}

      {/* Theme-Specific Rooftops */}
      <instancedMesh
        ref={roofMeshRef}
        args={[roofGeo, undefined, Math.max(1, buildings.length)]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          metalness={theme.buildingDefaults.metalness}
          roughness={Math.min(1, theme.buildingDefaults.roughness + 0.08)}
          wireframe={theme.buildingDefaults.wireframe}
          flatShading={theme.buildingDefaults.flatShading}
        />
      </instancedMesh>

      {/* Rooftop Gardens */}
      {gardenBuildings.length > 0 && (
        <instancedMesh
          ref={roofGardenMeshRef}
          args={[roofGardenGeo, undefined, Math.max(1, gardenBuildings.length)]}
        >
          <meshStandardMaterial color={theme.palette.foliage} roughness={0.85} />
        </instancedMesh>
      )}

      {/* Star Monuments */}
      {starBuildings.length > 0 && (
        <instancedMesh
          ref={starMeshRef}
          args={[starGeo, undefined, Math.max(1, starBuildings.length)]}
        >
          <meshStandardMaterial
            color="#E7B86A"
            emissive="#E7B86A"
            emissiveIntensity={0.45 + windowGlowFactor * 0.4}
            metalness={0.65}
            roughness={0.22}
          />
        </instancedMesh>
      )}

      {/* Activity Rooftop Beacons */}
      {litBuildings.length > 0 && (
        <instancedMesh
          ref={beaconMeshRef}
          args={[beaconGeo, undefined, Math.max(1, litBuildings.length)]}
        >
          <meshStandardMaterial
            color={theme.palette.accent}
            emissive={theme.palette.windowLit}
            emissiveIntensity={0.65}
          />
        </instancedMesh>
      )}

      {/* Selection ring & floating world-space label */}
      {activeBuilding && (
        <group position={[activeBuilding.position.x, 0.1, activeBuilding.position.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry
              args={[
                Math.max(activeBuilding.footprint.width, activeBuilding.footprint.depth) * 0.75,
                Math.max(activeBuilding.footprint.width, activeBuilding.footprint.depth) * 0.94,
                32,
              ]}
            />
            <meshBasicMaterial color="#E7B86A" side={THREE.DoubleSide} />
          </mesh>
          {showLabels && (
            <SceneLabel
              position={[0, activeBuilding.height + 2.4, 0]}
              distanceFactor={32}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap glass-panel"
              parts={[
                { text: activeBuilding.name },
                ...(activeBuilding.metrics.stars > 0
                  ? [{ text: `★ ${activeBuilding.metrics.stars}`, className: 'ml-1.5 font-mono-stat text-amber-500' }]
                  : []),
              ]}
            />
          )}
        </group>
      )}

      {/* Bounded fork satellites, antennas, PR cranes & issue pylons */}
      {featuredDetails.map((b, idx) => (
        <group key={`detail-${b.id}`} position={[b.position.x, 0, b.position.z]}>
          {Array.from({ length: Math.min(3, b.satelliteCount) }).map((_, i) => {
            const angle = (i / 3) * Math.PI * 2;
            const r = b.footprint.width * 0.72 + 0.55;
            return (
              <mesh
                key={i}
                position={[Math.cos(angle) * r, 0.72, Math.sin(angle) * r]}
                castShadow
              >
                <boxGeometry args={[0.55, 1.4, 0.55]} />
                <meshStandardMaterial color={b.accentColor} roughness={0.48} />
              </mesh>
            );
          })}
          {b.hasConstructionActivity && (
            <group
              ref={(el) => {
                craneGroupRefs.current[idx] = el;
              }}
              position={[b.footprint.width * 0.36, b.height + 0.2, b.footprint.depth * 0.36]}
            >
              <mesh position={[0, 0.8, 0]}>
                <cylinderGeometry args={[0.06, 0.08, 1.6, 6]} />
                <meshStandardMaterial color="#E7B86A" metalness={0.4} />
              </mesh>
              <mesh position={[0.5, 1.52, 0]}>
                <boxGeometry args={[1.35, 0.1, 0.1]} />
                <meshStandardMaterial color="#E7B86A" metalness={0.4} />
              </mesh>
            </group>
          )}
          {b.height >= 12 && !b.hasStarMonument && (
            <mesh position={[-b.footprint.width * 0.2, b.height + 1.1, -b.footprint.depth * 0.2]}>
              <cylinderGeometry args={[0.03, 0.05, 1.9, 5]} />
              <meshStandardMaterial color={theme.palette.accent} metalness={0.6} />
            </mesh>
          )}
          {b.hasInfrastructurePylon && (
            <mesh position={[-b.footprint.width * 0.56, 0.52, -b.footprint.depth * 0.56]}>
              <cylinderGeometry args={[0.12, 0.17, 1.05, 6]} />
              <meshStandardMaterial color={theme.palette.accent} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
