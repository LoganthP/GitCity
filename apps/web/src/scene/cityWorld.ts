import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import type * as THREE from 'three';
import {
  buildUrbanLayout,
  createCityDepthMaterial,
  createCityMaterial,
  createCityUniforms,
  createTerrainUniforms,
  loadSurfaceTextures,
  resolveSurfacePalette,
  type CityMaterialFlags,
  type CityUniforms,
  type QualitySettings,
  type SurfacePalette,
  type TerrainUniforms,
  type UrbanLayout,
} from '@gitcity/renderer-3d';
import type { CityCustomization, CityModel } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';

export interface CityMaterials {
  solid: THREE.Material;
  solidDepth: THREE.MeshDepthMaterial;
  sway: THREE.Material;
  swayDepth: THREE.MeshDepthMaterial;
  walk: THREE.Material;
}

export interface CityWorld {
  layout: UrbanLayout;
  uniforms: CityUniforms;
  terrain: TerrainUniforms;
  palette: SurfacePalette;
  materials: CityMaterials;
}

/** Everything the scene components share: the urban plan, one set of uniforms and a few materials. */
export function useCityWorld(
  city: CityModel,
  theme: ThemeManifest,
  customization: CityCustomization,
  quality: QualitySettings,
): CityWorld {
  const invalidate = useThree((s) => s.invalidate);

  const layout = useMemo(
    () =>
      buildUrbanLayout(city, {
        water: theme.environment.waterEnabled,
        density: quality.sceneryDensity,
      }),
    [city, theme.environment.waterEnabled, quality.sceneryDensity],
  );

  const palette = useMemo(
    () =>
      resolveSurfacePalette(theme, {
        ground: customization.groundColorOverride,
        road: customization.roadColorOverride,
      }),
    [theme, customization.groundColorOverride, customization.roadColorOverride],
  );

  // Uniform objects live as long as the canvas: they are mutated in place, never replaced.
  const { uniforms, terrain } = useMemo(
    () => ({ uniforms: createCityUniforms(theme), terrain: createTerrainUniforms() }),
    [],
  );

  const materials = useMemo(() => {
    const lite: CityMaterialFlags[] = quality.shading === 'lite' ? ['lite'] : [];
    const surface = (flags: CityMaterialFlags[] = []): THREE.Material => createCityMaterial(uniforms, [...flags, ...lite]);
    const set: CityMaterials = {
      solid: surface(),
      solidDepth: createCityDepthMaterial(uniforms),
      sway: surface(['sway']),
      swayDepth: createCityDepthMaterial(uniforms, ['sway']),
      walk: surface(['walk']),
    };
    return set;
  }, [uniforms, quality.shading]);

  useEffect(() => {
    // Lite shading never samples the scans, so it never downloads them.
    if (quality.shading === 'lite') return undefined;
    const slots: Record<string, THREE.IUniform[]> = {
      asphalt: [terrain.uAsphaltMap],
      pavers: [terrain.uPaverMap],
      grass: [terrain.uGrassMap],
      concrete: [uniforms.uConcrete],
      brick: [uniforms.uBrick],
    };
    const loaded = loadSurfaceTextures(`${import.meta.env.BASE_URL}textures/city/`, (name, texture) => {
      for (const slot of slots[name] ?? []) slot.value = texture;
      invalidate();
    });
    for (const [name, list] of Object.entries(slots)) {
      for (const slot of list) slot.value = loaded.textures[name as keyof typeof loaded.textures];
    }
    return loaded.dispose;
  }, [uniforms, terrain, quality.shading, invalidate]);

  useEffect(() => {
    uniforms.uWindowTint.value.set(theme.palette.windowLit);
    terrain.uGrass.value.copy(palette.grass);
    terrain.uSoil.value.copy(palette.soil);
    terrain.uRock.value.copy(palette.rock);
    terrain.uSand.value.copy(palette.sand);
    terrain.uAsphalt.value.copy(palette.asphalt);
    terrain.uPaving.value.copy(palette.paving);
    terrain.uMarking.value.copy(palette.marking);
    const grid = theme.environment.gridOverlay;
    const accent = uniforms.uWindowTint.value.clone().set(theme.palette.accent);
    terrain.uGridAccent.value.set(
      grid ? accent.r : 0,
      grid ? accent.g : 0,
      grid ? accent.b : 0,
      theme.id === 'neon' ? 1 : 0,
    );
    invalidate();
  }, [uniforms, terrain, theme, palette, invalidate]);

  useEffect(
    () => () => {
      for (const m of Object.values(materials)) (m as THREE.Material).dispose();
    },
    [materials],
  );

  return useMemo(
    () => ({ layout, palette, uniforms, terrain, materials }),
    [layout, palette, uniforms, terrain, materials],
  );
}
