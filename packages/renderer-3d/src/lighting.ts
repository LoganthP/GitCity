import type { DayNightPhase } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';

export interface ResolvedAtmosphere {
  phase: Exclude<DayNightPhase, 'auto'>;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  ambientColor: string;
  ambientIntensity: number;
  hemisphereSky: string;
  hemisphereGround: string;
  hemisphereIntensity: number;
  windowGlowFactor: number;
  streetlightIntensity: number;
  starVisibility: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [128, 128, 128];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g)
    .toString(16)
    .padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

export function lerpHexColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

interface PhaseStop {
  timeHour: number; // 0..24
  phase: Exclude<DayNightPhase, 'auto'>;
  skyTop: string;
  skyHorizon: string;
  sunColor: string;
  sunMult: number;
  ambientColor: string;
  ambientMult: number;
  windowGlow: number;
  streetlight: number;
  starVis: number;
  sunAzimuth: number;
  sunElevation: number;
}

/**
 * Sun path is composed for the hero camera (looking north-west): side light by day, long raking
 * shadows at golden hour, sunset behind the skyline, moonlight from the right at night.
 */
const PHASE_STOPS: PhaseStop[] = [
  {
    timeHour: 0,
    phase: 'night',
    skyTop: '#0B1325',
    skyHorizon: '#16243F',
    sunColor: '#90B8FF',
    sunMult: 0.42,
    ambientColor: '#3D5380',
    ambientMult: 0.72,
    windowGlow: 1.0,
    streetlight: 1.0,
    starVis: 1.0,
    sunAzimuth: -0.72,
    sunElevation: 0.62,
  },
  {
    timeHour: 5.5,
    phase: 'sunrise',
    skyTop: '#6A83B8',
    skyHorizon: '#F9C49A',
    sunColor: '#FFB673',
    sunMult: 0.92,
    ambientColor: '#FFE1CE',
    ambientMult: 0.85,
    windowGlow: 0.55,
    streetlight: 0.45,
    starVis: 0.15,
    sunAzimuth: -0.42,
    sunElevation: 0.2,
  },
  {
    timeHour: 12,
    phase: 'daylight',
    skyTop: '#CFE8F5',
    skyHorizon: '#F2FAFC',
    sunColor: '#FFF8E7',
    sunMult: 1.1,
    ambientColor: '#F5FAFD',
    ambientMult: 1.0,
    windowGlow: 0.18,
    streetlight: 0.0,
    starVis: 0.0,
    sunAzimuth: 2.02,
    sunElevation: 0.86,
  },
  {
    timeHour: 17,
    phase: 'golden_hour',
    skyTop: '#88AED6',
    skyHorizon: '#FFD18E',
    sunColor: '#FFC46B',
    sunMult: 1.05,
    ambientColor: '#FFE8C2',
    ambientMult: 0.92,
    windowGlow: 0.48,
    streetlight: 0.25,
    starVis: 0.0,
    sunAzimuth: 2.62,
    sunElevation: 0.42,
  },
  {
    timeHour: 19,
    phase: 'sunset',
    skyTop: '#4A5B8C',
    skyHorizon: '#F08E6E',
    sunColor: '#FF8A5B',
    sunMult: 0.78,
    ambientColor: '#D69CA6',
    ambientMult: 0.78,
    windowGlow: 0.8,
    streetlight: 0.75,
    starVis: 0.35,
    sunAzimuth: 3.55,
    sunElevation: 0.17,
  },
  {
    timeHour: 20.5,
    phase: 'blue_hour',
    skyTop: '#162547',
    skyHorizon: '#2D4B7A',
    sunColor: '#8FB9FF',
    sunMult: 0.52,
    ambientColor: '#4D6A9C',
    ambientMult: 0.76,
    windowGlow: 0.95,
    streetlight: 0.95,
    starVis: 0.75,
    sunAzimuth: 4.4,
    sunElevation: 0.4,
  },
  {
    timeHour: 24,
    phase: 'night',
    skyTop: '#0B1325',
    skyHorizon: '#16243F',
    sunColor: '#90B8FF',
    sunMult: 0.42,
    ambientColor: '#3D5380',
    ambientMult: 0.72,
    windowGlow: 1.0,
    streetlight: 1.0,
    starVis: 1.0,
    sunAzimuth: 5.563,
    sunElevation: 0.62,
  },
];

export const DAY_NIGHT_PHASE_HOURS: Record<Exclude<DayNightPhase, 'auto'>, number> = {
  sunrise: 5.75,
  daylight: 12,
  golden_hour: 17,
  sunset: 19,
  blue_hour: 20.5,
  night: 23,
};

export function resolveDayNightAtmosphere(
  theme: ThemeManifest,
  timeHours: number,
  phaseOverride: DayNightPhase,
  legacyTimeOfDay: 'day' | 'sunset' | 'night' | 'auto',
  skyColorOverride?: string,
): ResolvedAtmosphere {
  let effectiveHour = ((timeHours % 24) + 24) % 24;
  if (phaseOverride !== 'auto') {
    effectiveHour = DAY_NIGHT_PHASE_HOURS[phaseOverride];
  } else if (legacyTimeOfDay === 'night') {
    effectiveHour = 23;
  } else if (legacyTimeOfDay === 'sunset') {
    effectiveHour = 19;
  } else if (legacyTimeOfDay === 'day') {
    effectiveHour = theme.environment.defaultTimeOfDay === 'night' ? 23 : 12;
  }

  let prev = PHASE_STOPS[0]!;
  let next = PHASE_STOPS[PHASE_STOPS.length - 1]!;
  for (let i = 0; i < PHASE_STOPS.length - 1; i += 1) {
    if (effectiveHour >= PHASE_STOPS[i]!.timeHour && effectiveHour <= PHASE_STOPS[i + 1]!.timeHour) {
      prev = PHASE_STOPS[i]!;
      next = PHASE_STOPS[i + 1]!;
      break;
    }
  }

  const span = Math.max(0.01, next.timeHour - prev.timeHour);
  const t = Math.max(0, Math.min(1, (effectiveHour - prev.timeHour) / span));

  const isDaylike = effectiveHour >= 7.5 && effectiveHour <= 16.5;
  const themeDefaultNight = theme.environment.defaultTimeOfDay === 'night';

  let skyTop = lerpHexColor(prev.skyTop, next.skyTop, t);
  let skyHorizon = lerpHexColor(prev.skyHorizon, next.skyHorizon, t);

  if (isDaylike && !themeDefaultNight) {
    skyTop = lerpHexColor(skyTop, theme.palette.sky, 0.72);
    skyHorizon = lerpHexColor(skyHorizon, theme.palette.skyHorizon, 0.72);
  } else if (themeDefaultNight && (effectiveHour >= 21 || effectiveHour <= 4.5)) {
    skyTop = lerpHexColor(skyTop, theme.palette.sky, 0.68);
    skyHorizon = lerpHexColor(skyHorizon, theme.palette.skyHorizon, 0.68);
  }

  if (skyColorOverride) {
    skyTop = skyColorOverride;
    skyHorizon = lerpHexColor(skyColorOverride, '#FFFFFF', 0.18);
  }

  const sunAzimuth = prev.sunAzimuth + (next.sunAzimuth - prev.sunAzimuth) * t;
  const sunElevation = prev.sunElevation + (next.sunElevation - prev.sunElevation) * t;
  const r = 82;
  const sunX = Math.cos(sunElevation) * Math.cos(sunAzimuth) * r;
  const sunY = Math.max(11, Math.sin(sunElevation) * r);
  const sunZ = Math.cos(sunElevation) * Math.sin(sunAzimuth) * r;

  const sunMult = prev.sunMult + (next.sunMult - prev.sunMult) * t;
  const ambientMult = prev.ambientMult + (next.ambientMult - prev.ambientMult) * t;

  return {
    phase: t < 0.5 ? prev.phase : next.phase,
    skyTop,
    skyHorizon,
    fogColor: lerpHexColor(skyTop, skyHorizon, 0.55),
    fogDensity: theme.environment.fogDensity,
    sunColor: lerpHexColor(prev.sunColor, next.sunColor, t),
    sunIntensity: Math.max(0.45, theme.lighting.sunIntensity * sunMult),
    sunPosition: [sunX, sunY, sunZ],
    ambientColor: lerpHexColor(prev.ambientColor, next.ambientColor, t),
    ambientIntensity: Math.max(0.55, theme.lighting.ambientIntensity * ambientMult),
    hemisphereSky: lerpHexColor(skyTop, theme.lighting.hemisphereSky, 0.4),
    hemisphereGround: theme.lighting.hemisphereGround,
    hemisphereIntensity: 0.68,
    windowGlowFactor: prev.windowGlow + (next.windowGlow - prev.windowGlow) * t,
    streetlightIntensity: prev.streetlight + (next.streetlight - prev.streetlight) * t,
    starVisibility: prev.starVis + (next.starVis - prev.starVis) * t,
  };
}
