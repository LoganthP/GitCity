import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  albedoInk,
  createTerrainMaterial,
  createWaterShader,
  MASK_INK,
  paintLightPools,
  paintStreets,
  WATER_LEVEL,
  type QualitySettings,
  type Rect,
} from '@gitcity/renderer-3d';
import type { CityModel } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { CityWorld } from './cityWorld.js';

interface TerrainAndWaterProps {
  city: CityModel;
  world: CityWorld;
  theme: ThemeManifest;
  quality: QualitySettings;
  showRoads: boolean;
  showPark: boolean;
}

const EXTENT = 300;

function canvasTexture(canvas: HTMLCanvasElement | null, anisotropy: number): THREE.Texture | null {
  if (!canvas) return null;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  // The GPU copy is all we need once uploaded; release the (up to 64 MB) canvas backing store.
  t.onUpdate = () => {
    canvas.width = 1;
    canvas.height = 1;
    t.onUpdate = null;
  };
  return t;
}

export function TerrainAndWater({ city, world, theme, quality, showRoads, showPark }: TerrainAndWaterProps) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const { layout, uniforms, terrain, palette } = world;
  const parkEntranceX = city.calendarPark.origin.x + city.calendarPark.width / 2;

  const material = useMemo(() => createTerrainMaterial(uniforms, terrain, quality.shading === 'lite'), [uniforms, terrain, quality.shading]);
  useEffect(() => () => material.dispose(), [material]);

  const geometry = useMemo(() => {
    // Non-uniform grid: dense near the shore and core, coarse in the hills.
    const n = quality.shading === 'lite' ? 110 : 230;
    const cx = (layout.core.minX + layout.core.maxX) / 2;
    const cz = (layout.core.minZ + layout.core.maxZ) / 2;
    const g = new THREE.PlaneGeometry(2, 2, n, n);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const warp = (v: number): number => Math.sign(v) * (0.38 * Math.abs(v) + 0.62 * Math.abs(v) ** 2.6) * EXTENT;
    for (let i = 0; i < pos.count; i += 1) {
      const x = cx + warp(pos.getX(i));
      const z = cz + warp(pos.getZ(i));
      pos.setXYZ(i, x, layout.heightAt(x, z), z);
      uv.setXY(i, (x - (cx - EXTENT)) / (EXTENT * 2), 1 - (z - (cz - EXTENT)) / (EXTENT * 2));
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }, [layout, quality.shading]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Street plan → GPU textures. Repainted only when the plan or its visibility changes.
  useEffect(() => {
    const anisotropy = Math.min(quality.anisotropy, gl.capabilities.getMaxAnisotropy());
    const options = { roads: showRoads, park: showPark, parkEntranceX };
    const set = (slot: THREE.IUniform, value: THREE.Texture | null): void => {
      slot.value = value;
    };
    const detail = canvasTexture(
      paintStreets(layout, layout.detailRect, quality.streetTextureSize, MASK_INK, options),
      anisotropy,
    );
    const region = canvasTexture(paintStreets(layout, layout.regionRect, 2048, MASK_INK, options), anisotropy);
    const pools = canvasTexture(
      paintLightPools(
        showRoads ? layout : { ...layout, lamps: [] },
        layout.detailRect,
        1024,
        '#ffc27a',
        theme.palette.windowLit,
      ),
      anisotropy,
    );
    const vec = (r: Rect): THREE.Vector4 => new THREE.Vector4(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    set(terrain.tDetail, detail);
    set(terrain.tRegion, region);
    set(terrain.tPools, pools);
    terrain.uDetailRect.value = vec(layout.detailRect);
    terrain.uRegionRect.value = vec(layout.regionRect);
    invalidate();
    return () => {
      detail?.dispose();
      region?.dispose();
      pools?.dispose();
    };
  }, [gl, layout, terrain, showRoads, showPark, parkEntranceX, quality.streetTextureSize, quality.anisotropy, theme.palette.windowLit, invalidate]);

  // Lets the GLB exporter bake a plain colour map instead of the runtime mask shader.
  const userData = useMemo(
    () => ({
      bakeAlbedo: (): THREE.Texture | null => {
        const cx = (layout.core.minX + layout.core.maxX) / 2;
        const cz = (layout.core.minZ + layout.core.maxZ) / 2;
        const area = { minX: cx - EXTENT, maxX: cx + EXTENT, minZ: cz - EXTENT, maxZ: cz + EXTENT };
        const canvas = paintStreets(layout, area, 4096, albedoInk(palette), {
          roads: showRoads,
          park: showPark,
          parkEntranceX,
        });
        if (!canvas) return null;
        const t = new THREE.CanvasTexture(canvas);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      },
    }),
    [layout, palette, showRoads, showPark, parkEntranceX],
  );

  return (
    <>
      <mesh name="terrain" geometry={geometry} material={material} receiveShadow userData={userData} />
      {layout.coast && <WaterSurface world={world} reflectionSize={quality.reflectionSize} lite={quality.shading === 'lite'} />}
    </>
  );
}

function WaterSurface({ world, reflectionSize, lite }: { world: CityWorld; reflectionSize: number; lite: boolean }) {
  const { uniforms, palette } = world;

  const water = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1400, 1400);
    const shader = createWaterShader(reflectionSize > 0, lite);
    let mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    if (reflectionSize > 0) {
      mesh = new Reflector(geometry, {
        textureWidth: reflectionSize,
        textureHeight: Math.round(reflectionSize * 0.62),
        clipBias: 0.02,
        multisample: 0,
        shader,
      }) as unknown as typeof mesh;
    } else {
      mesh = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          name: shader.name,
          uniforms: THREE.UniformsUtils.clone(shader.uniforms),
          vertexShader: shader.vertexShader,
          fragmentShader: shader.fragmentShader,
        }),
      );
    }
    mesh.name = 'water';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = WATER_LEVEL;
    mesh.userData.glbExclude = true;
    return mesh;
  }, [reflectionSize, lite]);

  useEffect(
    () => () => {
      water.geometry.dispose();
      if (water instanceof Reflector) water.dispose();
      else water.material.dispose();
    },
    [water],
  );

  useFrame(() => {
    const u = water.material.uniforms;
    (u.color!.value as THREE.Color).copy(palette.water);
    (u.uDeep!.value as THREE.Color).copy(palette.water).multiplyScalar(0.22).lerp(new THREE.Color('#082a36'), 0.45);
    for (const key of ['uTime', 'uNight', 'uWet', 'uWind', 'uFogDensity'] as const) u[key]!.value = uniforms[key].value;
    for (const key of ['uSunColor', 'uHaze', 'uZenith', 'uHorizon'] as const) (u[key]!.value as THREE.Color).copy(uniforms[key].value);
    (u.uSunDir!.value as THREE.Vector3).copy(uniforms.uSunDir.value);
  });

  return <primitive object={water} />;
}
