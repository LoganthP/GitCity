import { describe, expect, it } from 'vitest';
import { generateCityModel } from '../../packages/city-engine/src/index.js';
import { createDemoDataset, normalizeGitHubFetchResult } from '../../packages/data-normalizer/src/index.js';
import {
  applyZoomStep,
  buildCinematicTourWaypoints,
  clampOrbitTarget,
  computeCameraPresetPose,
  computeCitySceneBounds,
  computeFitDistance,
  computeSafeFocusPose,
  computeZoomLimits,
  resolveDayNightAtmosphere,
} from '../../packages/renderer-3d/src/index.js';
import {
  extractParkSpecFromDataset,
  renderContributionParkToGif,
  renderContributionParkToSvg,
} from '../../packages/renderer-svg/src/index.js';
import { renderContributionParkToPngNode } from '../../packages/renderer-svg/src/png-encoder.js';
import { getThemeById } from '../../packages/theme-sdk/src/index.js';
import { makeMockFetchResult } from '../fixtures/githubFixtures.js';

describe('Centralized Camera Math & Day/Night Atmosphere', () => {
  it('computes dynamic scene Box3 bounds, zoom limits, and viewport fit distances', () => {
    const dataset = createDemoDataset();
    const city = generateCityModel(dataset, { themeId: 'emerald' });
    const bounds = computeCitySceneBounds(city);
    const limits = computeZoomLimits(bounds);

    expect(bounds.width).toBeGreaterThan(30);
    expect(bounds.depth).toBeGreaterThan(30);
    expect(limits.minDistance).toBeGreaterThanOrEqual(8);
    expect(limits.maxDistance).toBeGreaterThanOrEqual(165);

    const fitDist = computeFitDistance(bounds, 42, 16 / 10);
    expect(fitDist).toBeGreaterThan(limits.minDistance);
    expect(fitDist).toBeLessThanOrEqual(limits.maxDistance);

    const isoPose = computeCameraPresetPose('isometric', bounds, 1280, 800);
    const topPose = computeCameraPresetPose('topdown', bounds, 1280, 800);
    expect(topPose.position.y).toBeGreaterThan(isoPose.position.y);
  });

  it('handles perspective and orthographic zoom steps cleanly without boundary deadlocks', () => {
    const city = generateCityModel(createDemoDataset());
    const bounds = computeCitySceneBounds(city);
    const limits = computeZoomLimits(bounds);

    // Near maxDistance, zooming out clamps cleanly to maxDistance instead of ignoring
    const outRes = applyZoomStep({
      orthographic: false,
      cameraPosition: { x: limits.maxDistance - 5, y: 10, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      orthoZoom: 10,
      stepDelta: -1,
      limits,
    });
    const outLen = Math.hypot(outRes.position.x, outRes.position.y, outRes.position.z);
    expect(outLen).toBeCloseTo(limits.maxDistance, 2);

    // Zooming in reduces distance and clamps at minDistance
    const inRes = applyZoomStep({
      orthographic: false,
      cameraPosition: { x: limits.minDistance + 1, y: 0, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      orthoZoom: 10,
      stepDelta: 1,
      limits,
    });
    const inLen = Math.hypot(inRes.position.x, inRes.position.y, inRes.position.z);
    expect(inLen).toBeCloseTo(limits.minDistance, 2);

    // Orthographic zoom modifies orthoZoom rather than camera position
    const orthoIn = applyZoomStep({
      orthographic: true,
      cameraPosition: { x: 0, y: 80, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      orthoZoom: 10,
      stepDelta: 1,
      limits,
    });
    expect(orthoIn.orthoZoom).toBeGreaterThan(10);
    expect(orthoIn.position.y).toBe(80);
  });

  it('frames focused buildings at a safe non-clipping distance and clamps pan targets', () => {
    const city = generateCityModel(createDemoDataset());
    const bounds = computeCitySceneBounds(city);
    const limits = computeZoomLimits(bounds);
    const b = city.buildings[0]!;

    const focus = computeSafeFocusPose(
      b.position,
      b.height,
      b.footprint.width * 0.7,
      bounds,
      { x: 50, y: 40, z: 50 },
    );
    const dist = Math.hypot(
      focus.position.x - focus.target.x,
      focus.position.y - focus.target.y,
      focus.position.z - focus.target.z,
    );
    expect(dist).toBeGreaterThanOrEqual(limits.minDistance);
    expect(focus.position.y).toBeGreaterThan(b.height);

    const clamped = clampOrbitTarget({ x: 9999, y: -50, z: -9999 }, bounds);
    expect(clamped.x).toBeLessThanOrEqual(bounds.maxX + 20);
    expect(clamped.y).toBe(0);
    expect(clamped.z).toBeGreaterThanOrEqual(bounds.minZ - 20);
  });

  it('builds safe Catmull-Rom waypoints for all 8 cinematic tour modes & resolves day/night phases', () => {
    const city = generateCityModel(createDemoDataset());
    const bounds = computeCitySceneBounds(city);
    const modes = [
      'overview',
      'isometric_flyover',
      'district_tour',
      'park_tour',
      'spotlight',
      'monument_tour',
      'ground_level',
      'orbit_showcase',
    ] as const;

    for (const mode of modes) {
      const wp = buildCinematicTourWaypoints(mode, city, bounds);
      expect(wp.positions.length).toBeGreaterThanOrEqual(3);
      expect(wp.lookTargets.length).toBe(wp.positions.length);
    }

    const theme = getThemeById('emerald');
    const sunrise = resolveDayNightAtmosphere(theme, 12, 'sunrise', 'auto');
    const night = resolveDayNightAtmosphere(theme, 12, 'night', 'auto');
    expect(night.windowGlowFactor).toBeGreaterThan(sunrise.windowGlowFactor);
    expect(night.streetlightIntensity).toBeGreaterThan(sunrise.streetlightIntensity);
  });
});

describe('Contribution Calendar Park Animated SVG, GIF & PNG Exporters', () => {
  it('renders GitHub-safe animated and static Contribution Park SVGs with XML escaping', () => {
    const raw = makeMockFetchResult('evil<script>user');
    const ds = normalizeGitHubFetchResult(raw);
    const spec = extractParkSpecFromDataset(ds);

    const animatedSvg = renderContributionParkToSvg(spec, {
      themeId: 'neon',
      animated: true,
      animationStyle: 'wave',
      width: 960,
      height: 240,
    });
    expect(animatedSvg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(animatedSvg).toContain('@keyframes gcTileAnim');
    expect(animatedSvg).toContain('&lt;script&gt;');
    expect(animatedSvg).not.toContain('<script>');

    const staticSvg = renderContributionParkToSvg(spec, {
      themeId: 'emerald',
      animated: false,
      width: 960,
      height: 240,
    });
    expect(staticSvg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(staticSvg).not.toContain('@keyframes');
  });

  it('encodes valid looping GIF89a and PNG binaries under target README size limits', async () => {
    const ds = createDemoDataset();
    const spec = extractParkSpecFromDataset(ds);

    const gif = renderContributionParkToGif(spec, {
      width: 960,
      height: 240,
      themeId: 'emerald',
      animationStyle: 'wave',
      durationSec: 4,
      fps: 12,
    });
    expect(gif.frameCount).toBe(48);
    expect(String.fromCharCode(...gif.bytes.slice(0, 6))).toBe('GIF89a');
    expect(gif.bytes[gif.bytes.length - 1]).toBe(0x3b); // GIF trailer
    expect(gif.bytes.byteLength).toBeLessThan(2 * 1024 * 1024);

    const png = await renderContributionParkToPngNode(spec, {
      width: 960,
      height: 240,
      themeId: 'sakura',
    });
    expect(Array.from(png.slice(0, 4))).toEqual([137, 80, 78, 71]);
  });
});
