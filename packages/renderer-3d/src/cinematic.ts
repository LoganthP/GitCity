import * as THREE from 'three';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type { ResolvedAtmosphere } from './lighting.js';

export type CityWeather = 'clear' | 'rain' | 'snow' | 'petals' | 'stars';

/** Fully numeric lighting state (linear colour), so two states can be blended every frame. */
export interface CinematicLighting {
  zenith: THREE.Color;
  horizon: THREE.Color;
  haze: THREE.Color;
  sunColor: THREE.Color;
  fillSky: THREE.Color;
  fillGround: THREE.Color;
  sunAzimuth: number;
  sunElevation: number;
  sunIntensity: number;
  fillIntensity: number;
  environmentIntensity: number;
  exposure: number;
  night: number;
  windowGlow: number;
  lampPower: number;
  stars: number;
  fogDensity: number;
  cloudCover: number;
  wetness: number;
  snowCover: number;
  precipitation: number;
  wind: number;
}

const color = (hex: string): THREE.Color => new THREE.Color(hex);

const step01 = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Turns the UI-level atmosphere (theme + time of day) and weather into a physically plausible
 * light rig: strong warm key light, cool sky fill, haze that matches the horizon.
 */
export function resolveCinematicLighting(
  theme: ThemeManifest,
  atmosphere: ResolvedAtmosphere,
  weather: CityWeather,
  options: { customSky?: boolean } = {},
): CinematicLighting {
  const night = step01(0.62, 1, atmosphere.windowGlowFactor) * step01(0.3, 0.9, atmosphere.starVisibility);
  const day = 1 - step01(0.15, 0.6, atmosphere.windowGlowFactor);
  const nocturnalTheme = theme.environment.defaultTimeOfDay === 'night';

  const zenith = color(atmosphere.skyTop);
  const horizon = color(atmosphere.skyHorizon);
  if (!options.customSky) {
    // Theme skies are UI pastels; pull them towards real scattering colours while keeping the tint.
    zenith.lerp(color('#1d5cad'), 0.84 * day * (nocturnalTheme ? 0.45 : 1));
    horizon.lerp(color('#9fc3de'), 0.78 * day);
    const dusk = (1 - day) * (1 - night);
    zenith.lerp(color('#2d4a86'), 0.62 * dusk);
    horizon.lerp(color('#f0a368'), 0.5 * dusk * (1 - step01(0.5, 0.75, atmosphere.starVisibility)));
    zenith.lerp(color('#081430'), 0.72 * night);
    // Light pollution above the skyline.
    horizon.lerp(color('#3c4660'), 0.6 * night);
  }

  const wet = weather === 'rain' ? 1 : 0;
  const snow = weather === 'snow' ? 1 : 0;
  const overcast = wet * 0.86 + snow * 0.7 + (weather === 'petals' ? 0.12 : 0);
  if (overcast > 0) {
    const luma = (c: THREE.Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const lz = luma(zenith);
    const lh = luma(horizon);
    zenith.lerp(new THREE.Color(lh * 0.62, lh * 0.67, lh * 0.74).lerp(new THREE.Color(lz, lz, lz * 1.1), 0.35), overcast);
    horizon.lerp(new THREE.Color(lh * 0.86, lh * 0.9, lh * 0.96), overcast);
  }

  const twilight = (1 - day) * (1 - night);
  const haze = horizon.clone().lerp(zenith, 0.3 + 0.32 * twilight).multiplyScalar(1 - 0.12 * day - 0.25 * twilight);
  const sunIntensity = atmosphere.sunIntensity * (3.7 - night * 2.45) * (1 - overcast * 0.72);
  const position = new THREE.Vector3(...atmosphere.sunPosition).normalize();

  return {
    zenith,
    horizon,
    haze,
    sunColor: color(atmosphere.sunColor).lerp(color('#ffe2b8'), 0.45 * day).lerp(color('#ffb67c'), 0.5 * twilight),
    fillSky: zenith.clone().lerp(horizon, 0.45 - 0.3 * twilight).lerp(color('#6f8fd0'), night * 0.6).lerp(color('#b9b6ac'), 0.42 * day),
    fillGround: color(theme.palette.groundSecondary).multiplyScalar(0.35).lerp(color('#5a4631'), night * 0.45),
    sunAzimuth: Math.atan2(position.z, position.x),
    sunElevation: Math.asin(position.y),
    sunIntensity,
    fillIntensity: 0.36 + twilight * 0.3 + night * 1.15 + overcast * 0.35,
    environmentIntensity: 0.66 + night * 0.9,
    exposure: 0.94 + night * 0.24 - day * 0.02,
    night,
    windowGlow: atmosphere.windowGlowFactor,
    lampPower: Math.min(1, atmosphere.streetlightIntensity + overcast * 0.35),
    stars: atmosphere.starVisibility * (1 - overcast) + (weather === 'stars' ? 0.4 * night : 0),
    fogDensity: theme.environment.fogDensity * (0.36 + wet * 0.5 + snow * 0.38),
    cloudCover: weather === 'stars' ? 0.1 : 0.4 + overcast * 0.6,
    wetness: wet,
    snowCover: snow,
    precipitation: weather === 'clear' ? 0 : 1,
    wind: 0.8 + wet * 1.3 + snow * 0.4,
  };
}

const COLOR_KEYS = ['zenith', 'horizon', 'haze', 'sunColor', 'fillSky', 'fillGround'] as const;
const NUMBER_KEYS = [
  'sunElevation',
  'sunIntensity',
  'fillIntensity',
  'environmentIntensity',
  'exposure',
  'night',
  'windowGlow',
  'lampPower',
  'stars',
  'fogDensity',
  'cloudCover',
  'wetness',
  'snowCover',
  'precipitation',
  'wind',
] as const;

export function cloneLighting(source: CinematicLighting): CinematicLighting {
  const out = { ...source };
  for (const k of COLOR_KEYS) out[k] = source[k].clone();
  return out;
}

/** Moves `current` towards `target`; returns the largest remaining relative difference. */
export function blendLighting(current: CinematicLighting, target: CinematicLighting, alpha: number): number {
  let rest = 0;
  for (const k of COLOR_KEYS) {
    const a = current[k];
    const b = target[k];
    rest = Math.max(rest, Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
    a.lerp(b, alpha);
  }
  for (const k of NUMBER_KEYS) {
    const diff = target[k] - current[k];
    rest = Math.max(rest, Math.abs(diff) * (k === 'fogDensity' ? 80 : 0.6));
    current[k] += diff * alpha;
  }
  // The sun always travels the short way round.
  let turn = target.sunAzimuth - current.sunAzimuth;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  current.sunAzimuth += turn * alpha;
  return Math.max(rest, Math.abs(turn) * 0.4);
}

export function sunDirection(lighting: CinematicLighting, out = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(lighting.sunElevation);
  return out.set(
    c * Math.cos(lighting.sunAzimuth),
    Math.sin(lighting.sunElevation),
    c * Math.sin(lighting.sunAzimuth),
  );
}

export interface SurfacePalette {
  grass: THREE.Color;
  soil: THREE.Color;
  rock: THREE.Color;
  sand: THREE.Color;
  asphalt: THREE.Color;
  paving: THREE.Color;
  marking: THREE.Color;
  water: THREE.Color;
  foliage: THREE.Color[];
}

/** Derives believable ground materials from a theme palette while honouring user overrides. */
export function resolveSurfacePalette(
  theme: ThemeManifest,
  overrides: { ground?: string; road?: string } = {},
): SurfacePalette {
  const p = theme.palette;
  const style = theme.environment.treeStyle;
  const natural = style === 'deciduous' || style === 'pine' || style === 'palm' || style === 'sakura';
  const foliage = color(p.foliage);
  const grass = overrides.ground
    ? color(overrides.ground)
    : natural
      ? color(style === 'palm' ? '#5d692e' : '#454f22').lerp(style === 'sakura' ? color('#7c9a58') : foliage, 0.1)
      : style === 'voxel'
        ? color('#6fae4c')
        : color(p.ground);
  const darkTheme = theme.environment.defaultTimeOfDay === 'night';
  const leaf = (hex: string, t: number): THREE.Color => foliage.clone().lerp(color(hex), t);
  return {
    grass,
    soil: grass.clone().lerp(color('#6a5638'), natural ? 0.4 : 0.05),
    rock: color(natural ? '#5d574c' : p.groundSecondary).lerp(color(p.groundSecondary), natural ? 0.04 : 0.3),
    sand: color(p.ground).lerp(color('#cdb88f'), natural ? 0.75 : 0.2),
    asphalt: overrides.road ? color(overrides.road) : color(p.road).lerp(color('#34373b'), darkTheme ? 0.3 : 0.78),
    paving: color(p.groundSecondary).lerp(color('#a9a49a'), darkTheme ? 0.18 : 0.72),
    marking: color(p.roadMarking),
    water: color(p.water),
    foliage:
      style === 'deciduous'
        ? [leaf('#43592a', 0.88), leaf('#5c6c30', 0.88), leaf('#2f4726', 0.88), leaf('#777638', 0.9)]
        : style === 'pine'
          ? [leaf('#2c4a2f', 0.72), leaf('#38583a', 0.7), leaf('#24402c', 0.72)]
          : style === 'palm'
            ? [leaf('#4f7a2d', 0.6), leaf('#6b8f38', 0.6)]
            : style === 'sakura'
              ? [leaf('#f3a9c0', 0.4), leaf('#f7c6d4', 0.5), leaf('#e58aa8', 0.45), color('#7d9a55')]
              : [leaf('#ffffff', 0), leaf('#ffffff', 0.12), leaf('#000000', 0.12)],
  };
}
