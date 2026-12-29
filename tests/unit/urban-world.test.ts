import { describe, expect, it } from 'vitest';
import { generateCityModel } from '../../packages/city-engine/src/index.js';
import { createDemoDataset, normalizeGitHubFetchResult } from '../../packages/data-normalizer/src/index.js';
import {
  adaptQualityToSoftwareRendering,
  addRepositoryBuilding,
  blendLighting,
  buildSceneryVariants,
  buildCinematicTourWaypoints,
  buildUrbanLayout,
  cloneLighting,
  computeCitySceneBounds,
  distanceToRect,
  easeFlight,
  GeometryBuilder,
  isSoftwareRendererName,
  QUALITY_PRESETS,
  resolveCinematicLighting,
  resolveDayNightAtmosphere,
  sampleCameraFlight,
  samplePath,
  silhouetteIndex,
  type Rect,
} from '../../packages/renderer-3d/src/index.js';
import { getThemeById, listThemes } from '../../packages/theme-sdk/src/index.js';
import { makeMockFetchResult } from '../fixtures/githubFixtures.js';

const demo = generateCityModel(createDemoDataset());

/** `three` is a dependency of the renderer package only, so vectors are borrowed from its output. */
const sample = buildCinematicTourWaypoints('overview', demo, computeCitySceneBounds(demo)).positions[0]!;
const vec = (x = 0, y = 0, z = 0) => sample.clone().set(x, y, z);

/** A dense profile: many repositories in few districts, the hardest case for street routing. */
function denseCity() {
  const dataset = normalizeGitHubFetchResult(makeMockFetchResult('dense'));
  const base = dataset.repositories[0]!;
  dataset.repositories = Array.from({ length: 180 }, (_, i) => ({
    ...base,
    id: `repo-${i}`,
    name: `repo-${i}`,
    nameWithOwner: `dense/repo-${i}`,
    primaryLanguage: ['TypeScript', 'Python', 'Go', 'Rust'][i % 4]!,
    commitCount: (i * 37) % 900,
    createdAt: new Date(Date.UTC(2020, 0, 1 + i * 7)).toISOString(),
  }));
  return generateCityModel(dataset);
}

const footprintsOf = (city: typeof demo): Rect[] =>
  city.buildings.map((b) => ({
    minX: b.position.x - b.footprint.width / 2,
    maxX: b.position.x + b.footprint.width / 2,
    minZ: b.position.z - b.footprint.depth / 2,
    maxZ: b.position.z + b.footprint.depth / 2,
  }));

describe('Urban layout', () => {
  it('is deterministic, and planting density never moves scenery buildings', () => {
    const a = buildUrbanLayout(demo, { water: true, density: 1 });
    const b = buildUrbanLayout(demo, { water: true, density: 1 });
    const sparse = buildUrbanLayout(demo, { water: true, density: 0.4 });
    expect(JSON.stringify(a.trees)).toBe(JSON.stringify(b.trees));
    expect(sparse.infill).toEqual(a.infill);
    expect(sparse.skyline).toEqual(a.skyline);
    expect(sparse.trees.length).toBeLessThan(a.trees.length);
  });

  it.each([
    ['demo', demo],
    ['dense', denseCity()],
  ])('keeps streets, scenery and trees clear of repository buildings (%s)', (_name, city) => {
    const layout = buildUrbanLayout(city, { water: true });
    const footprints = footprintsOf(city);
    const gap = (x: number, z: number) => Math.min(...footprints.map((f) => distanceToRect(f, x, z)));
    const least = (values: number[]) => values.reduce((m, v) => Math.min(m, v), Infinity);
    const streetGap = least(
      layout.streets.flatMap((s) => samplePath(s.points, 0.5, s.closed).map((p) => gap(p.x, p.z) - s.width / 2)),
    );
    const lotGap = least([...layout.infill, ...layout.skyline].map((l) => gap(l.x, l.z) - l.size / 2));
    expect(streetGap).toBeGreaterThan(0);
    expect(lotGap).toBeGreaterThan(0);
    expect(least(layout.trees.map((t) => gap(t.x, t.z)))).toBeGreaterThan(0.3);
    expect(layout.lanes.length).toBeGreaterThan(4);
  });

  it('keeps infill lower than the typical repository building', () => {
    const layout = buildUrbanLayout(demo, { water: true });
    const heights = demo.buildings.map((b) => b.height).sort((a, b) => a - b);
    const median = heights[Math.floor(heights.length / 2)]!;
    expect(Math.max(...layout.infill.map((l) => l.height))).toBeLessThan(median);
  });

  it('puts land under the city and water beyond the quay, only for themes with water', () => {
    const wet = buildUrbanLayout(demo, { water: true });
    for (const b of demo.buildings) expect(wet.heightAt(b.position.x, b.position.z)).toBe(0);
    expect(wet.heightAt(0, wet.coast!.seaZ + 20)).toBeLessThan(-1);
    const dry = buildUrbanLayout(demo, { water: false });
    expect(dry.coast).toBeNull();
    expect(dry.bridge).toBeNull();
    expect(dry.heightAt(0, wet.coast!.seaZ + 20)).toBeGreaterThanOrEqual(0);
  });
});

describe('Procedural architecture', () => {
  it.each(listThemes().map((t) => t.id))('models valid geometry with intact repository identity (%s)', (themeId) => {
    const theme = getThemeById(themeId);
    const main = new GeometryBuilder();
    const detail = new GeometryBuilder();
    demo.buildings.forEach((b, row) => addRepositoryBuilding(b, row, main, detail, { theme, withDetail: true, showDecorations: true }));
    const geometry = main.build();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const data = geometry.getAttribute('aCity');
    const top = demo.buildings.map(() => 0);
    let spill = 0;
    for (let i = 0; i < position.count; i += 1) {
      const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (!(n > 0.98 && n < 1.02) || !Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))) {
        throw new Error(`invalid vertex ${i}`);
      }
      const row = data.getZ(i);
      const b = demo.buildings[row]!;
      top[row] = Math.max(top[row]!, position.getY(i));
      spill = Math.max(
        spill,
        Math.abs(position.getX(i) - b.position.x) - b.footprint.width / 2,
        Math.abs(position.getZ(i) - b.position.z) - b.footprint.depth / 2,
      );
    }
    expect(spill).toBeLessThan(1.2);
    // Modelled height still encodes commits: it matches the engine's value (crowns may add a little).
    demo.buildings.forEach((b, row) => {
      expect(top[row]!).toBeGreaterThanOrEqual(b.height * 0.97);
      expect(top[row]!).toBeLessThan(b.height * 1.3 + 2.5);
    });
    expect(buildSceneryVariants(theme, false).length).toBeGreaterThan(8);
  });

  it('gives consecutive repositories in a district different silhouettes', () => {
    const a = silhouetteIndex('typescript', 4);
    expect(silhouetteIndex('typescript', 5)).toBe(a + 1);
    expect(silhouetteIndex('python', 0)).not.toBe(silhouetteIndex('rust', 0));
  });
});

describe('Cinematic camera and lighting', () => {
  it('flies between poses without jumps and lands exactly on target', () => {
    const from = { position: vec(60, 30, 60), target: vec(0, 2, 0) };
    const to = { position: vec(-20, 14, 8), target: vec(-24, 6, 0) };
    const out = { position: vec(), target: vec() };
    sampleCameraFlight(from, to, 0, out);
    expect(out.position.distanceTo(from.position)).toBeLessThan(1e-3);
    const last = out.position.clone();
    for (let i = 1; i <= 200; i += 1) {
      sampleCameraFlight(from, to, i / 200, out);
      expect(out.position.distanceTo(last)).toBeLessThan(3);
      last.copy(out.position);
    }
    expect(out.position.distanceTo(to.position)).toBeLessThan(1e-6);
    expect(out.target.distanceTo(to.target)).toBeLessThan(1e-6);
    expect(easeFlight(0.5)).toBeCloseTo(0.5, 5);
  });

  it('blends smoothly from day to night and dims the sun in rain', () => {
    const theme = getThemeById('emerald');
    const light = (phase: 'daylight' | 'night', weather: 'clear' | 'rain') =>
      resolveCinematicLighting(theme, resolveDayNightAtmosphere(theme, 12, phase, 'auto'), weather);
    const day = light('daylight', 'clear');
    const night = light('night', 'clear');
    expect(day.night).toBe(0);
    expect(night.night).toBeGreaterThan(0.9);
    expect(night.sunIntensity).toBeLessThan(day.sunIntensity);
    expect(light('daylight', 'rain').sunIntensity).toBeLessThan(day.sunIntensity * 0.6);

    const current = cloneLighting(day);
    let rest = 1;
    for (let i = 0; i < 400 && rest > 0.001; i += 1) rest = blendLighting(current, night, 0.08);
    expect(rest).toBeLessThanOrEqual(0.001);
    expect(day.night).toBe(0);
  });
});

describe('Quality presets', () => {
  it('reserve expensive features for the upper presets', () => {
    for (const id of ['battery', 'low'] as const) {
      const q = QUALITY_PRESETS[id];
      expect([q.shading, q.postprocessing, q.reflectionSize, q.shadows]).toEqual(['lite', 'none', 0, false]);
    }
    expect(QUALITY_PRESETS.high.reflectionSize).toBeGreaterThan(0);
    expect(QUALITY_PRESETS.ultra.sceneryDensity).toBeGreaterThan(QUALITY_PRESETS.balanced.sceneryDensity);
  });

  it('switches only the light presets to the software-rendering profile', () => {
    expect(isSoftwareRendererName('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))')).toBe(true);
    expect(isSoftwareRendererName('ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)')).toBe(false);
    expect(adaptQualityToSoftwareRendering(QUALITY_PRESETS.low).dpr).toEqual([0.6, 0.6]);
    expect(adaptQualityToSoftwareRendering(QUALITY_PRESETS.high)).toBe(QUALITY_PRESETS.high);
  });
});
