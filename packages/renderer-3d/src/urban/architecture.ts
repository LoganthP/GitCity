import type { BuildingStyleVariant, CityBuilding, CityCustomization, DistrictId } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import type * as THREE from 'three';
import {
  chamferPolygon,
  circlePolygon,
  GeometryBuilder,
  mixRgb,
  rectPolygon,
  rgb,
  rotatePolygon,
  scalePolygon,
  scaleRgb,
  SURFACE,
  type Color3,
  type SurfaceKind,
} from './geometry-builder.js';
import { clamp, hashText, seededRandom, type Vec2 } from './math.js';

/**
 * Procedural architecture. Each repository building is generated from its own GitHub identity
 * (repo id → silhouette, height → massing, language colour → glazing & light lines, stars / forks /
 * PRs / issues → rooftop and annexe structures), so no two repositories share a model.
 */

interface Spec {
  w: number;
  d: number;
  h: number;
  floors: number;
  rng: () => number;
  /** Language colour. */
  accent: Color3;
  wall: Color3;
  glass: Color3;
  dark: Color3;
  roof: Color3;
  theme: ThemeManifest;
  main: GeometryBuilder;
  detail: GeometryBuilder | null;
  scenery: boolean;
}

const NEUTRAL_WALLS = ['#cdc5b6', '#dcdcd6', '#b9b2a6', '#8f9498', '#c2ae97', '#d8d2c6', '#6f767b', '#a89f93'];
const BRICKS = ['#8c4a37', '#9b5a43', '#7a4335', '#a56a4c', '#b08a6a'];
const GLASSES = ['#7fa3b5', '#6f93a0', '#89a6ad', '#5f7f95', '#93a9a4', '#a39a86'];

const pick = <T,>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;

const floorsIn = (s: Spec, h: number): number => Math.max(1, Math.round((h / s.h) * s.floors));

/** A glazed volume with parapet and, when close detail is enabled, floor plates. */
function volume(
  s: Spec,
  kind: SurfaceKind,
  polygon: Vec2[],
  y0: number,
  y1: number,
  tint: Color3,
  opts: { bay?: number; topScale?: number; twist?: number; parapet?: boolean; smooth?: boolean } = {},
): void {
  const { main } = s;
  main.surface(kind, tint);
  main.prism(polygon, y0, y1, {
    bay: opts.bay,
    topScale: opts.topScale,
    twist: opts.twist,
    smooth: opts.smooth,
    floors: floorsIn(s, y1 - y0),
    floor0: Math.round((y0 / s.h) * s.floors),
    capColor: s.roof,
  });
  if (opts.parapet !== false && !opts.twist && (opts.topScale ?? 1) === 1) {
    main.surface(SURFACE.solid, scaleRgb(s.wall, 0.9));
    ringWall(main, polygon, y1 - 0.04, 0.16, 0.055, opts.smooth);
  }
}

/** Thin upstand following a polygon outline: parapets, cornices, crown frames. */
function ringWall(b: GeometryBuilder, polygon: Vec2[], y: number, h: number, t: number, smooth = false): void {
  const outer = scalePolygon(polygon, 1 + t * 0.35);
  b.prism(outer, y, y + h, { floors: 1, cap: false, smooth });
  const inner = scalePolygon(polygon, 1 - t);
  const n = polygon.length;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const o0 = outer[i]!;
    const o1 = outer[j]!;
    const i0 = inner[i]!;
    const i1 = inner[j]!;
    b.quad([o0.x, y + h, o0.z], [o1.x, y + h, o1.z], [i1.x, y + h, i1.z], [i0.x, y + h, i0.z]);
    b.quad([i1.x, y, i1.z], [i0.x, y, i0.z], [i0.x, y + h, i0.z], [i1.x, y + h, i1.z]);
  }
}

function lightLine(s: Spec, polygon: Vec2[], y: number, h = 0.075, grow = 1.016): void {
  s.main.surface(SURFACE.accentLight, s.accent);
  s.main.prism(scalePolygon(polygon, grow), y, y + h, { floors: 1, cap: false });
}

function podium(s: Spec, polygon: Vec2[], h: number): void {
  s.main.surface(SURFACE.storefront, s.wall);
  s.main.prism(polygon, 0, h, { bay: 0.55, floors: 1, capColor: s.roof });
  s.main.surface(SURFACE.solid, scaleRgb(s.wall, 0.86));
  s.main.prism(scalePolygon(polygon, 1.03), h, h + 0.07, { floors: 1, capKind: SURFACE.solid, bottom: true });
  if (!s.scenery) {
    // Entrance canopy + language-coloured fascia on the two streetside faces.
    s.main.surface(SURFACE.metal, scaleRgb(s.dark, 1.2));
    s.main.box(0, h * 0.62, s.d * 0.53 + 0.12, s.w * 0.34, 0.045, 0.34);
    s.main.box(s.w * 0.53 + 0.12, h * 0.62, 0, 0.34, 0.045, s.d * 0.34);
    s.main.surface(SURFACE.accentLight, s.accent);
    s.main.box(0, h * 0.62 + 0.05, s.d * 0.53 + 0.27, s.w * 0.3, 0.07, 0.02);
    s.main.box(s.w * 0.53 + 0.27, h * 0.62 + 0.05, 0, 0.02, 0.07, s.d * 0.3);
  }
}

function rooftop(s: Spec, w: number, d: number, y: number, opts: { mast?: boolean; busy?: number } = {}): void {
  const b = s.detail ?? (s.scenery ? null : s.main);
  if (!b) return;
  const { rng } = s;
  const roll = rng();
  // Lift core / plant room.
  b.surface(SURFACE.solid, scaleRgb(s.wall, 0.8));
  const px = (rng() - 0.5) * w * 0.3;
  const pz = (rng() - 0.5) * d * 0.3;
  b.box(px, y, pz, w * 0.3, 0.34, d * 0.26);
  if (roll < 0.34) {
    const rows = Math.max(1, Math.floor((d * 0.72) / 0.42));
    for (let r = 0; r < rows; r += 1) {
      const z = -d * 0.36 + (r + 0.5) * ((d * 0.72) / rows);
      if (Math.abs(z - pz) < d * 0.15) continue;
      b.surface(SURFACE.solar, [0.02, 0.04, 0.1]);
      b.quad([-w * 0.36, y + 0.06, z + 0.13], [w * 0.36, y + 0.06, z + 0.13], [w * 0.36, y + 0.2, z - 0.11], [-w * 0.36, y + 0.2, z - 0.11], 0, 0, Math.round(w * 3), 1);
      b.surface(SURFACE.metal, [0.3, 0.32, 0.34]);
      b.box(0, y, z - 0.1, w * 0.7, 0.18, 0.02);
    }
  } else if (roll < 0.6) {
    b.surface(SURFACE.metal, [0.5, 0.52, 0.54]);
    const n = 2 + Math.floor(rng() * 4 * (opts.busy ?? 1));
    for (let i = 0; i < n; i += 1) {
      const x = (rng() - 0.5) * w * 0.68;
      const z = (rng() - 0.5) * d * 0.68;
      b.box(x, y, z, 0.24, 0.15, 0.2);
      b.cylinder(x, y + 0.15, z, 0.075, 0.03, 8);
    }
    b.box(-w * 0.2, y + 0.05, d * 0.28, w * 0.45, 0.07, 0.08);
  } else if (roll < 0.8) {
    // Roof garden.
    b.surface(SURFACE.foliage, [0.1, 0.2, 0.05]);
    b.box(-w * 0.2, y, d * 0.24, w * 0.44, 0.09, d * 0.34);
    b.box(w * 0.28, y, -d * 0.18, w * 0.24, 0.09, d * 0.5);
    for (let i = 0; i < 4; i += 1) {
      b.dome((rng() - 0.65) * w * 0.4, y + 0.08, d * (0.12 + rng() * 0.24), 0.11 + rng() * 0.05, 1.3, 2, 6);
    }
  } else {
    // Timber water tank on a steel frame.
    b.surface(SURFACE.metal, [0.16, 0.16, 0.17]);
    const x = -w * 0.24;
    const z = d * 0.22;
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      b.box(x + dx * 0.13, y, z + dz * 0.13, 0.025, 0.24, 0.025);
    }
    b.surface(SURFACE.solid, [0.2, 0.12, 0.07]);
    b.cylinder(x, y + 0.24, z, 0.19, 0.3, 10);
    b.cone(x, y + 0.54, z, 0.2, 0.13, 10);
  }
  if (opts.mast) {
    const h = clamp(s.h * 0.16, 0.8, 3.4);
    b.surface(SURFACE.metal, [0.55, 0.57, 0.6]);
    b.prism(circlePolygon(0.05, 5, px, pz), y + 0.34, y + 0.34 + h, { floors: 1, topScale: 0.3, cap: false });
    b.box(px, y + 0.34 + h * 0.5, pz, 0.32, 0.02, 0.02);
    b.box(px, y + 0.34 + h * 0.66, pz, 0.02, 0.02, 0.24);
    b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
    b.box(px, y + 0.34 + h, pz, 0.07, 0.07, 0.07);
  }
}

// ---------------------------------------------------------------------------------------------
// Contemporary silhouettes
// ---------------------------------------------------------------------------------------------

function setbackTower(s: Spec): void {
  const pod = Math.min(0.72, s.h * 0.2);
  podium(s, rectPolygon(s.w * 1.02, s.d * 1.02), pod);
  const cut = Math.min(s.w, s.d) * (0.06 + s.rng() * 0.14);
  const base = chamferPolygon(s.w * 0.94, s.d * 0.94, cut);
  const y1 = s.h * (0.55 + s.rng() * 0.12);
  const y2 = s.h * (0.8 + s.rng() * 0.07);
  volume(s, SURFACE.curtainGlass, base, pod + 0.07, y1, s.glass);
  const p2 = chamferPolygon(s.w * 0.74, s.d * 0.8, cut);
  volume(s, SURFACE.curtainGlass, p2, y1, y2, s.glass);
  const p3 = chamferPolygon(s.w * 0.56, s.d * 0.56, cut * 0.7);
  volume(s, SURFACE.curtainGlass, p3, y2, s.h, s.glass, { parapet: false });
  lightLine(s, base, y1 - 0.12);
  lightLine(s, p2, y2 - 0.12);
  // Open crown frame.
  s.main.surface(SURFACE.metal, scaleRgb(s.wall, 0.9));
  ringWall(s.main, p3, s.h, Math.min(0.7, s.h * 0.05), 0.05);
  lightLine(s, p3, s.h + Math.min(0.62, s.h * 0.044));
  // Louvred plant floors break up tall shafts.
  if (s.h > 10) {
    for (const [poly, y] of [[base, y1 * 0.52], [p2, y1 + (y2 - y1) * 0.5]] as const) {
      s.main.surface(SURFACE.metal, scaleRgb(s.wall, 0.45));
      s.main.prism(scalePolygon(poly, 1.012), y, y + 0.34, { floors: 1, cap: false });
      s.main.surface(SURFACE.solid, scaleRgb(s.wall, 0.95));
      for (const dy of [-0.03, 0.34]) s.main.prism(scalePolygon(poly, 1.05), y + dy, y + dy + 0.05, { floors: 1, bottom: true, capKind: SURFACE.solid });
    }
  }
  if (s.detail) {
    s.detail.surface(SURFACE.metal, scaleRgb(s.wall, 0.75));
    const n = Math.max(2, Math.round(s.w / 0.62));
    for (let i = 1; i < n; i += 1) {
      const x = -s.w * 0.47 + (i / n) * s.w * 0.94;
      if (Math.abs(x) > s.w * 0.47 - cut) continue;
      for (const z of [s.d * 0.47, -s.d * 0.47]) {
        s.detail.box(x, pod + 0.07, z, 0.035, y1 - pod - 0.1, 0.11);
      }
    }
  }
  rooftop(s, s.w * 0.5, s.d * 0.5, s.h, { mast: s.h > 9 });
}

function twistTower(s: Spec): void {
  const pod = 0.7;
  podium(s, circlePolygon(Math.max(s.w, s.d) * 0.52, 20, 0, 0, Math.min(s.w, s.d) * 0.52), pod);
  const total = (0.6 + s.rng() * 0.7) * (s.rng() < 0.5 ? -1 : 1);
  const steps = clamp(Math.round(s.h * 1.1), 8, 26);
  const size = Math.min(s.w, s.d) * 0.86;
  const base = chamferPolygon(size, size, size * 0.2);
  for (let i = 0; i < steps; i += 1) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const k0 = 1 - t0 * 0.24;
    const k1 = 1 - t1 * 0.24;
    const y0 = pod + 0.07 + (s.h - pod - 0.07) * t0;
    const y1 = pod + 0.07 + (s.h - pod - 0.07) * t1;
    const poly = scalePolygon(rotatePolygon(base, total * t0), k0);
    volume(s, SURFACE.curtainGlass, poly, y0, y1, s.glass, {
      twist: total / steps,
      topScale: k1 / k0,
      parapet: false,
    });
    if (s.detail || i % 3 === 0) {
      const b = s.detail ?? s.main;
      b.surface(SURFACE.solid, s.wall);
      b.prism(scalePolygon(poly, 1.045), y0 - 0.03, y0 + 0.03, { floors: 1, bottom: true, capKind: SURFACE.solid });
    }
  }
  const top = scalePolygon(rotatePolygon(base, total), 0.76);
  s.main.surface(SURFACE.metal, s.wall);
  ringWall(s.main, top, s.h - 0.02, 0.4, 0.06);
  lightLine(s, top, s.h + 0.3);
  rooftop(s, size * 0.5, size * 0.5, s.h, { mast: s.h > 12 });
}

function roundTower(s: Spec): void {
  const pod = Math.min(0.72, s.h * 0.2);
  podium(s, rectPolygon(s.w, s.d), pod);
  const poly = circlePolygon(s.w * 0.45, 28, 0, 0, s.d * 0.45);
  const y1 = s.h * 0.9;
  volume(s, SURFACE.ribbon, poly, pod + 0.07, y1, s.glass, { smooth: true, parapet: false, bay: 0.5 });
  if (s.detail) {
    s.detail.surface(SURFACE.solid, s.wall);
    const every = Math.max(1, Math.round(s.floors / 22));
    for (let f = 1; f < floorsIn(s, y1); f += every) {
      const y = pod + 0.07 + ((y1 - pod) * f) / floorsIn(s, y1);
      if (y > y1 - 0.1) break;
      s.detail.prism(scalePolygon(poly, 1.05), y - 0.025, y + 0.025, { floors: 1, smooth: true, capKind: SURFACE.solid, bottom: true });
    }
  }
  const crown = scalePolygon(poly, 0.78);
  volume(s, SURFACE.curtainGlass, crown, y1, s.h, s.glass, { smooth: true, parapet: false });
  s.main.surface(SURFACE.solid, s.wall);
  ringWall(s.main, poly, y1 - 0.04, 0.2, 0.06, true);
  lightLine(s, crown, s.h - 0.1, 0.06, 1.03);
  rooftop(s, s.w * 0.5, s.d * 0.5, s.h, { mast: s.h > 10 });
}

function decoTower(s: Spec): void {
  const stone = mixRgb(rgb('#d3c4a8'), s.accent, 0.08);
  const tiers = s.h > 9 ? 4 : 3;
  podium({ ...s, wall: stone }, rectPolygon(s.w * 1.02, s.d * 1.02), Math.min(0.75, s.h * 0.2));
  let y = Math.min(0.75, s.h * 0.2) + 0.07;
  const shares = [0.42, 0.25, 0.19, 0.14];
  const body = s.h - y;
  const norm = shares.slice(0, tiers).reduce((a, b) => a + b, 0);
  for (let i = 0; i < tiers; i += 1) {
    const k = 0.95 - i * 0.19;
    const y1 = y + (body * shares[i]!) / norm;
    const poly = rectPolygon(s.w * k, s.d * k);
    volume({ ...s, wall: stone }, SURFACE.fins, poly, y, y1, stone, { bay: 0.42 });
    if (s.detail) {
      s.detail.surface(SURFACE.solid, scaleRgb(stone, 0.94));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          s.detail.box((sx * s.w * k) / 2, y, (sz * s.d * k) / 2, 0.16, y1 - y + 0.22, 0.16);
        }
      }
    }
    y = y1;
  }
  lightLine(s, rectPolygon(s.w * 0.57, s.d * 0.57), y - 0.2);
  const spire = clamp(s.h * 0.17, 0.5, 4);
  s.main.surface(SURFACE.metal, mixRgb([0.62, 0.6, 0.52], s.accent, 0.25));
  s.main.prism(circlePolygon(Math.min(s.w, s.d) * 0.17, 8), y, y + spire * 0.45, { floors: 1, topScale: 0.4 });
  s.main.prism(circlePolygon(Math.min(s.w, s.d) * 0.06, 6), y + spire * 0.45, y + spire, { floors: 1, topScale: 0.1, cap: false });
  s.main.surface(SURFACE.beacon, [1, 0.12, 0.08]);
  s.main.box(0, y + spire, 0, 0.06, 0.06, 0.06);
}

function residentialTower(s: Spec): void {
  const pod = Math.min(0.66, s.h * 0.24);
  podium(s, rectPolygon(s.w, s.d), pod);
  const w = s.w * 0.9;
  const d = s.d * 0.72;
  const poly = rectPolygon(w, d);
  volume(s, SURFACE.punched, poly, pod + 0.07, s.h, s.wall, { bay: 0.6 });
  // Stair core in brick or tinted render.
  s.main.surface(SURFACE.brick, mixRgb(s.wall, s.accent, 0.4));
  s.main.box(-w * 0.32, 0, 0, w * 0.2, s.h + 0.3, d * 1.08, { capKind: SURFACE.roof });
  const floors = floorsIn(s, s.h - pod);
  const fh = (s.h - pod - 0.07) / floors;
  const every = floors > 26 ? 2 : 1;
  const b = s.detail;
  if (b) {
    const cols = Math.max(1, Math.floor((w * 0.62) / 0.75));
    for (let f = 0; f < floors; f += every) {
      const y = pod + 0.07 + f * fh;
      for (let c = 0; c < cols; c += 1) {
        const x = -w * 0.18 + (c + 0.5) * ((w * 0.66) / cols);
        const bw = ((w * 0.66) / cols) * 0.8;
        for (const side of [1, -1]) {
          const z = side * (d / 2 + 0.13);
          b.surface(SURFACE.solid, scaleRgb(s.wall, 1.02));
          b.box(x, y - 0.015, z, bw, 0.04, 0.26);
          b.surface(SURFACE.glassRail, s.glass);
          b.quad(
            side > 0 ? [x - bw / 2, y + 0.025, z + 0.125] : [x + bw / 2, y + 0.025, z - 0.125],
            side > 0 ? [x + bw / 2, y + 0.025, z + 0.125] : [x - bw / 2, y + 0.025, z - 0.125],
            side > 0 ? [x + bw / 2, y + 0.21, z + 0.125] : [x - bw / 2, y + 0.21, z - 0.125],
            side > 0 ? [x - bw / 2, y + 0.21, z + 0.125] : [x + bw / 2, y + 0.21, z - 0.125],
          );
        }
      }
    }
  }
  lightLine(s, poly, s.h - 0.1);
  rooftop(s, w * 0.9, d * 0.9, s.h, { mast: s.h > 12 });
}

function brickBlock(s: Spec): void {
  const brick = s.scenery ? s.wall : mixRgb(rgb(pick(s.rng, BRICKS)), s.accent, 0.14);
  const pod = Math.min(0.62, s.h * 0.3);
  podium({ ...s, wall: scaleRgb(brick, 0.85) }, rectPolygon(s.w * 0.98, s.d * 0.98), pod);
  const poly = rectPolygon(s.w * 0.95, s.d * 0.95);
  volume({ ...s, wall: brick }, SURFACE.brick, poly, pod + 0.07, s.h, brick, { bay: 0.52, parapet: false });
  const trim = mixRgb(rgb('#d9cfbd'), brick, 0.2);
  s.main.surface(SURFACE.solid, trim);
  s.main.prism(scalePolygon(poly, 1.05), s.h - 0.16, s.h, { floors: 1, cap: false, bottom: true });
  ringWall(s.main, scalePolygon(poly, 1.05), s.h - 0.02, 0.14, 0.07);
  if (s.detail) {
    s.detail.surface(SURFACE.solid, trim);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        s.detail.box((sx * s.w * 0.95) / 2, pod, (sz * s.d * 0.95) / 2, 0.12, s.h - pod - 0.1, 0.12);
      }
    }
    if (!s.scenery) {
      // Fire escape.
      s.detail.surface(SURFACE.metal, [0.08, 0.08, 0.09]);
      const fl = floorsIn(s, s.h - pod);
      const fh = (s.h - pod) / fl;
      for (let f = 1; f < Math.min(fl, 16); f += 1) {
        const y = pod + f * fh;
        s.detail.box(s.w * 0.475 + 0.12, y, 0, 0.22, 0.02, 0.8);
        s.detail.beam([s.w * 0.475 + 0.14, y - fh + 0.02, f % 2 ? -0.32 : 0.32], [s.w * 0.475 + 0.14, y, f % 2 ? 0.32 : -0.32], 0.035);
        s.detail.box(s.w * 0.475 + 0.22, y + 0.12, 0, 0.012, 0.012, 0.8);
      }
    }
  }
  if (!s.scenery) lightLine(s, scalePolygon(poly, 1.05), s.h - 0.2, 0.035);
  rooftop(s, s.w * 0.85, s.d * 0.85, s.h, { mast: s.h > 9 });
}

function twinTower(s: Spec): void {
  const pod = Math.min(0.8, s.h * 0.2);
  podium(s, rectPolygon(s.w, s.d), pod);
  const w = s.w * 0.4;
  const h2 = s.h * (0.74 + s.rng() * 0.12);
  const a = rectPolygon(w, s.d * 0.84, -s.w * 0.25, 0);
  const b = rectPolygon(w, s.d * 0.84, s.w * 0.25, 0);
  const build = (poly: Vec2[], h: number, x: number): void => {
    volume(s, SURFACE.curtainGlass, poly, pod + 0.07, h, s.glass, { parapet: false });
    // Blade walls sandwich the glass.
    s.main.surface(SURFACE.solid, s.wall);
    for (const side of [-1, 1]) {
      s.main.box(x + (side * w) / 2, pod, 0, 0.09, h - pod + 0.3, s.d * 0.9);
    }
    s.main.surface(SURFACE.accentLight, s.accent);
    s.main.box(x, h + 0.06, s.d * 0.425, w * 0.86, 0.06, 0.03);
    s.main.box(x, h + 0.06, -s.d * 0.425, w * 0.86, 0.06, 0.03);
  };
  build(a, s.h, -s.w * 0.25);
  build(b, h2, s.w * 0.25);
  const bridges = Math.max(1, Math.floor(s.h / 6));
  for (let i = 0; i < bridges; i += 1) {
    const y = pod + (h2 - pod) * ((i + 0.72) / (bridges + 0.3));
    s.main.surface(SURFACE.curtainGlass, s.glass);
    s.main.box(0, y, 0, s.w * 0.14, 0.42, s.d * 0.3, { capKind: SURFACE.metal, floors: 1 });
  }
  s.main.place(0, 0, 0);
  rooftop(s, w * 0.9, s.d * 0.7, h2, {});
}

function diagridTower(s: Spec): void {
  const pod = 0.7;
  podium(s, rectPolygon(s.w, s.d), pod);
  const poly = chamferPolygon(s.w * 0.92, s.d * 0.92, Math.min(s.w, s.d) * 0.24);
  const mid = s.h * 0.5;
  volume(s, SURFACE.diagrid, poly, pod + 0.07, mid, s.glass, { topScale: 0.9, parapet: false, bay: 0.7 });
  volume(s, SURFACE.diagrid, scalePolygon(poly, 0.9), mid, s.h * 0.94, s.glass, { topScale: 0.66, parapet: false, bay: 0.7 });
  const top = scalePolygon(poly, 0.9 * 0.66);
  s.main.surface(SURFACE.curtainGlass, s.glass);
  s.main.prism(top, s.h * 0.94, s.h, { topScale: 0.5, floors: 1 });
  lightLine(s, scalePolygon(poly, 0.9), mid - 0.03);
  lightLine(s, top, s.h * 0.94 - 0.03, 0.06);
  const b = s.detail ?? s.main;
  b.surface(SURFACE.metal, [0.6, 0.62, 0.65]);
  b.prism(circlePolygon(0.06, 6), s.h, s.h + clamp(s.h * 0.14, 0.6, 3), { floors: 1, topScale: 0.2, cap: false });
  b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
  b.box(0, s.h + clamp(s.h * 0.14, 0.6, 3), 0, 0.07, 0.07, 0.07);
}

function stackedBoxes(s: Spec): void {
  const parts = clamp(Math.round(s.h / 2.6), 2, 6);
  const step = s.h / parts;
  for (let i = 0; i < parts; i += 1) {
    const k = 0.94 - (i % 2) * 0.16 - i * 0.03;
    const ox = (s.rng() - 0.5) * s.w * 0.14;
    const oz = (s.rng() - 0.5) * s.d * 0.14;
    const poly = rectPolygon(s.w * k, s.d * (1.72 - k) * 0.94 > s.d ? s.d * 0.94 : s.d * k, i ? ox : 0, i ? oz : 0);
    const kind = i === 0 ? SURFACE.storefront : i % 3 === 1 ? SURFACE.curtainGlass : i % 3 === 2 ? SURFACE.punched : SURFACE.ribbon;
    const tint = kind === SURFACE.curtainGlass || kind === SURFACE.ribbon ? s.glass : s.wall;
    s.main.surface(kind, tint);
    s.main.prism(poly, i * step + 0.05, (i + 1) * step - 0.04, {
      floors: floorsIn(s, step),
      floor0: i * floorsIn(s, step),
      bay: 0.58,
      capColor: s.roof,
      bottom: true,
    });
    const cx = poly.reduce((a, p) => a + p.x, 0) / 4;
    const cz = poly.reduce((a, p) => a + p.z, 0) / 4;
    s.main.surface(SURFACE.solid, scaleRgb(s.wall, 0.95));
    s.main.box(cx, (i + 1) * step - 0.05, cz, s.w * k * 1.05, 0.08, (poly[0]!.z - poly[2]!.z) * 1.05, { capKind: SURFACE.roof });
    if (i === parts - 1) {
      s.main.surface(SURFACE.accentLight, s.accent);
      s.main.prism(scalePolygon(poly, 1.055), s.h - 0.1, s.h - 0.05, { floors: 1, cap: false });
    }
  }
  rooftop(s, s.w * 0.6, s.d * 0.6, s.h + 0.03, { mast: s.h > 12 });
}

function sawtoothLoft(s: Spec): void {
  const brick = s.scenery ? s.wall : mixRgb(rgb(pick(s.rng, BRICKS)), s.accent, 0.12);
  const wallH = s.h * 0.78;
  s.main.surface(SURFACE.brick, brick);
  s.main.prism(rectPolygon(s.w * 0.98, s.d * 0.98), 0, wallH, { bay: 0.7, floors: floorsIn(s, wallH), capColor: s.roof });
  const teeth = Math.max(2, Math.round(s.w / 0.95));
  const tw = (s.w * 0.98) / teeth;
  const z = s.d * 0.49;
  for (let i = 0; i < teeth; i += 1) {
    const x0 = -s.w * 0.49 + i * tw;
    const x1 = x0 + tw;
    const top = s.h;
    s.main.surface(SURFACE.metal, [0.36, 0.38, 0.4]);
    s.main.quad([x0, top, z], [x1, wallH, z], [x1, wallH, -z], [x0, top, -z]);
    s.main.surface(SURFACE.ribbon, s.glass);
    s.main.quad([x0, wallH, -z], [x0, wallH, z], [x0, top, z], [x0, top, -z], 0, 0, Math.round(s.d / 0.5), 1);
    s.main.surface(SURFACE.solid, brick);
    s.main.triangle([x0, wallH, z], [x1, wallH, z], [x0, top, z]);
    s.main.triangle([x1, wallH, -z], [x0, wallH, -z], [x0, top, -z]);
  }
  if (!s.scenery) lightLine(s, rectPolygon(s.w * 0.98, s.d * 0.98), wallH - 0.08, 0.04);
  s.main.surface(SURFACE.brick, scaleRgb(brick, 0.9));
  s.main.box(s.w * 0.36, wallH, -s.d * 0.34, 0.2, s.h * 0.55, 0.2, { capKind: SURFACE.roof });
}

function campusBlock(s: Spec): void {
  const a = rectPolygon(s.w * 0.44, s.d * 0.96, -s.w * 0.27, 0);
  const c = rectPolygon(s.w * 0.56, s.d * 0.42, s.w * 0.2, -s.d * 0.27);
  volume(s, SURFACE.ribbon, a, 0, s.h, mixRgb(s.glass, s.wall, 0.3), { bay: 0.6 });
  volume(s, SURFACE.punched, c, 0, s.h * 0.78, s.wall, { bay: 0.6 });
  // Glazed atrium in the crook of the L.
  s.main.surface(SURFACE.storefront, s.wall);
  s.main.box(s.w * 0.12, 0, s.d * 0.14, s.w * 0.36, Math.min(0.8, s.h * 0.4), s.d * 0.4, { capKind: SURFACE.darkGlass, bay: 0.4 });
  s.main.surface(SURFACE.foliage, [0.1, 0.2, 0.05]);
  s.main.box(s.w * 0.36, 0, s.d * 0.3, s.w * 0.22, 0.1, s.d * 0.32);
  s.main.surface(SURFACE.accentLight, s.accent);
  s.main.box(-s.w * 0.27, s.h - 0.1, 0, s.w * 0.45, 0.05, s.d * 0.97);
  if (s.detail) {
    s.detail.surface(SURFACE.solar, [0.02, 0.04, 0.1]);
    for (let i = 0; i < 4; i += 1) {
      const z = -s.d * 0.36 + i * s.d * 0.24;
      s.detail.quad([-s.w * 0.45, s.h + 0.05, z + 0.12], [-s.w * 0.1, s.h + 0.05, z + 0.12], [-s.w * 0.1, s.h + 0.18, z - 0.1], [-s.w * 0.45, s.h + 0.18, z - 0.1], 0, 0, 4, 1);
    }
    s.detail.surface(SURFACE.metal, [0.5, 0.52, 0.54]);
    s.detail.box(s.w * 0.22, s.h * 0.78, -s.d * 0.28, 0.5, 0.18, 0.26);
  }
}

function minimalPrism(s: Spec): void {
  const split = 0.3 + s.rng() * 0.3;
  const a = rectPolygon(s.w * 0.94, s.d * 0.94);
  volume(s, SURFACE.fins, a, 0, s.h * split, s.wall, { bay: 0.4 });
  s.main.surface(SURFACE.darkGlass, [0.03, 0.035, 0.04]);
  s.main.prism(scalePolygon(a, 0.86), s.h * split, s.h * split + 0.18, { floors: 1 });
  volume(s, SURFACE.fins, scalePolygon(a, 0.96), s.h * split + 0.18, s.h, s.wall, { bay: 0.4 });
  s.main.surface(SURFACE.solid, s.wall);
  s.main.prism(scalePolygon(a, 0.96), s.h * split + 0.17, s.h * split + 0.2, { floors: 1, bottom: true, cap: false });
  lightLine(s, scalePolygon(a, 0.96), s.h - 0.09);
  rooftop(s, s.w * 0.7, s.d * 0.7, s.h, {});
}

// ---------------------------------------------------------------------------------------------
// Themed silhouettes
// ---------------------------------------------------------------------------------------------

function flaredRoof(s: Spec, w: number, d: number, y: number, h: number, tint: Color3, closed: boolean): void {
  // Two-slope hipped roof with lifted corners.
  const k = closed ? 0.02 : 0.42;
  const mid = 0.72;
  const eave: Array<[number, number, number]> = [];
  const ring = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
  for (const [sx, sz] of ring) eave.push([(sx * w) / 2, y + h * 0.16, (sz * d) / 2]);
  s.main.surface(SURFACE.tiles, tint);
  for (let i = 0; i < 4; i += 1) {
    const [ax, az] = ring[i]!;
    const [bx, bz] = ring[(i + 1) % 4]!;
    const a = eave[i]!;
    const b = eave[(i + 1) % 4]!;
    const m: [number, number, number] = [((ax + bx) * w) / 4, y, ((az + bz) * d) / 4];
    const a2: [number, number, number] = [(ax * w * mid) / 2, y + h * 0.34, (az * d * mid) / 2];
    const b2: [number, number, number] = [(bx * w * mid) / 2, y + h * 0.34, (bz * d * mid) / 2];
    const m2: [number, number, number] = [(a2[0] + b2[0]) / 2, y + h * 0.3, (a2[2] + b2[2]) / 2];
    const a3: [number, number, number] = [(ax * w * k) / 2, y + h, (az * d * k) / 2];
    const b3: [number, number, number] = [(bx * w * k) / 2, y + h, (bz * d * k) / 2];
    s.main.quad(a, m, m2, a2, 0, 0, 6, 2);
    s.main.quad(m, b, b2, m2, 0, 0, 6, 2);
    s.main.quad(a2, m2, [(a3[0] + b3[0]) / 2, a3[1], (a3[2] + b3[2]) / 2], a3, 0, 2, 6, 6);
    s.main.quad(m2, b2, b3, [(a3[0] + b3[0]) / 2, a3[1], (a3[2] + b3[2]) / 2], 0, 2, 6, 6);
  }
  s.main.surface(SURFACE.solid, scaleRgb(tint, 0.5));
  s.main.quad(
    [-w / 2, y + 0.01, -d / 2],
    [w / 2, y + 0.01, -d / 2],
    [w / 2, y + 0.01, d / 2],
    [-w / 2, y + 0.01, d / 2],
  );
}

function pagoda(s: Spec): void {
  const tiers = clamp(Math.round(s.h / 2.3), 1, 7);
  const timber = rgb('#5b2f22');
  const roof = mixRgb(rgb('#3a4048'), s.accent, 0.3);
  const plaster = mixRgb(rgb('#f1e8da'), s.accent, 0.08);
  s.main.surface(SURFACE.solid, rgb('#a29a8e'));
  s.main.box(0, 0, 0, s.w * 1.04, 0.2, s.d * 1.04);
  s.main.box(0, 0, s.d * 0.55, s.w * 0.34, 0.1, 0.3);
  const body = s.h * (tiers === 1 ? 0.62 : 0.86) - 0.2;
  const step = body / tiers;
  for (let i = 0; i < tiers; i += 1) {
    const k = 0.78 - (i / Math.max(1, tiers)) * 0.3;
    const y = 0.2 + i * step;
    const wallH = step * 0.68;
    s.main.surface(SURFACE.shoji, plaster);
    s.main.prism(rectPolygon(s.w * k, s.d * k), y, y + step, { bay: 0.42, floors: Math.max(1, Math.round(wallH / 0.7)), cap: false });
    const b = s.detail ?? s.main;
    b.surface(SURFACE.solid, timber);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.box(sx * s.w * k * 0.5, y, sz * s.d * k * 0.5, 0.1, wallH, 0.1);
      }
    }
    b.box(0, y + 0.02, 0, s.w * k * 1.14, 0.05, s.d * k * 1.14);
    s.main.surface(SURFACE.lamp, rgb('#ffb45e'));
    for (const sx of [-1, 1]) s.main.box(sx * s.w * k * 0.56, y + wallH * 0.62, s.d * k * 0.56, 0.08, 0.13, 0.08);
    const last = i === tiers - 1;
    flaredRoof(s, s.w * (k + 0.34), s.d * (k + 0.34), y + wallH, last ? s.h - y - wallH : step * 0.62, roof, last);
  }
  s.main.surface(SURFACE.metal, rgb('#c9a24a'));
  s.main.prism(circlePolygon(0.05, 6), s.h - 0.05, s.h + clamp(s.h * 0.1, 0.4, 1.6), { floors: 1, topScale: 0.2, cap: false });
  for (let i = 0; i < 3; i += 1) s.main.cylinder(0, s.h + 0.1 + i * 0.12, 0, 0.12 - i * 0.025, 0.04, 8);
}

function crenellate(b: GeometryBuilder, w: number, d: number, y: number): void {
  const nx = Math.max(2, Math.round(w / 0.36));
  const nz = Math.max(2, Math.round(d / 0.36));
  for (let i = 0; i < nx; i += 1) {
    const x = -w / 2 + ((i + 0.5) * w) / nx;
    b.box(x, y, d / 2, (w / nx) * 0.55, 0.17, 0.09);
    b.box(x, y, -d / 2, (w / nx) * 0.55, 0.17, 0.09);
  }
  for (let i = 0; i < nz; i += 1) {
    const z = -d / 2 + ((i + 0.5) * d) / nz;
    b.box(w / 2, y, z, 0.09, 0.17, (d / nz) * 0.55);
    b.box(-w / 2, y, z, 0.09, 0.17, (d / nz) * 0.55);
  }
}

function castle(s: Spec): void {
  const stone = mixRgb(rgb(pick(s.rng, ['#b9ad98', '#a89d8b', '#c4b8a2'])), s.accent, s.scenery ? 0 : 0.16);
  const roof = mixRgb(rgb('#5a3a34'), s.accent, 0.4);
  const keepH = s.h * 0.8;
  const w = s.w * 0.74;
  const d = s.d * 0.74;
  s.main.surface(SURFACE.lancet, stone);
  s.main.prism(rectPolygon(w * 1.1, d * 1.1), 0, 0.5, { bay: 0.6, floors: 1, topScale: 0.92, capColor: stone });
  s.main.prism(rectPolygon(w, d), 0.4, keepH, { bay: 0.6, floors: Math.max(1, floorsIn(s, keepH) - 1), capColor: stone });
  s.main.surface(SURFACE.solid, scaleRgb(stone, 0.92));
  s.main.prism(rectPolygon(w * 1.1, d * 1.1), keepH - 0.2, keepH + 0.05, { floors: 1, bottom: true, cap: false });
  ringWall(s.main, rectPolygon(w * 1.1, d * 1.1), keepH, 0.1, 0.08);
  crenellate(s.detail ?? s.main, w * 1.1, d * 1.1, keepH + 0.1);
  // Pitched hall roof.
  flaredRoof(s, w * 0.84, d * 0.84, keepH, s.h - keepH, roof, true);
  const corners = s.h > 5 ? 4 : 2;
  for (let i = 0; i < corners; i += 1) {
    const sx = i % 2 === 0 ? 1 : -1;
    const sz = i < 2 ? sx : -sx;
    const r = Math.min(s.w, s.d) * (i === 0 ? 0.16 : 0.125);
    const th = s.h * (i === 0 ? 1.02 : 0.68 + s.rng() * 0.16);
    s.main.surface(SURFACE.lancet, stone);
    s.main.cylinder((sx * w) / 2, 0, (sz * d) / 2, r, th, 12, { bay: 0.5, floors: Math.max(1, Math.round(th / 0.9)) });
    s.main.surface(SURFACE.tiles, roof);
    s.main.cone((sx * w) / 2, th, (sz * d) / 2, r * 1.35, r * 3.1, 12);
    if (i === 0) {
      s.main.surface(SURFACE.solid, [0.2, 0.15, 0.1]);
      s.main.box((sx * w) / 2, th + r * 3, (sz * d) / 2, 0.025, 0.6, 0.025);
      s.main.surface(SURFACE.paint, s.accent);
      s.main.box((sx * w) / 2 + 0.2, th + r * 3 + 0.38, (sz * d) / 2, 0.38, 0.2, 0.012);
    }
  }
  s.main.surface(SURFACE.lamp, rgb('#ff9a3c'));
  s.main.box(-0.24, 0.5, d * 0.52, 0.06, 0.12, 0.06);
  s.main.box(0.24, 0.5, d * 0.52, 0.06, 0.12, 0.06);
  s.main.surface(SURFACE.solid, [0.12, 0.07, 0.04]);
  s.main.box(0, 0, d * 0.53, 0.34, 0.48, 0.12);
}

function cyberMonolith(s: Spec): void {
  const shell = mixRgb(rgb('#1a2232'), s.accent, 0.08);
  const levels = clamp(Math.round(s.h / 4), 1, 5);
  let y = 0;
  let k = 0.98;
  const cut = Math.min(s.w, s.d) * 0.16;
  for (let i = 0; i < levels; i += 1) {
    const y1 = i === levels - 1 ? s.h : y + (s.h / levels) * (0.85 + s.rng() * 0.3);
    const poly = i % 2 === 0 ? chamferPolygon(s.w * k, s.d * k, cut) : rectPolygon(s.w * k, s.d * k);
    volume(s, SURFACE.cyber, poly, y, y1, shell, { parapet: false, bay: 0.5 });
    lightLine(s, poly, y1 - 0.07, 0.06, 1.015);
    s.main.surface(SURFACE.metal, scaleRgb(shell, 0.8));
    s.main.prism(scalePolygon(poly, 1.05), y1 - 0.02, y1 + 0.07, { floors: 1, bottom: true, capKind: SURFACE.metal });
    y = y1;
    k -= 0.1 + s.rng() * 0.05;
  }
  // Vertical light seams and an animated display.
  s.main.surface(SURFACE.accentLight, s.accent);
  s.main.box(s.w * 0.3, 0.3, s.d * 0.495, 0.045, s.h * 0.6, 0.03);
  s.main.box(-s.w * 0.495, 0.3, s.d * 0.2, 0.03, s.h * 0.5, 0.045);
  if (s.h > 6) {
    s.main.surface(SURFACE.screen, s.accent);
    const y0 = s.h * 0.2;
    s.main.quad([-s.w * 0.34, y0, s.d * 0.5], [s.w * 0.1, y0, s.d * 0.5], [s.w * 0.1, y0 + s.h * 0.2, s.d * 0.5], [-s.w * 0.34, y0 + s.h * 0.2, s.d * 0.5]);
  }
  rooftop(s, s.w * 0.45, s.d * 0.45, s.h + 0.07, { mast: s.h > 5, busy: 0.6 });
}

function domeHabitat(s: Spec): void {
  const shell = mixRgb(rgb('#c4ccd6'), s.accent, 0.1);
  const r = Math.min(s.w, s.d) * 0.46;
  const drums = clamp(Math.round(s.h / 4.5), 1, 4);
  let y = 0.2;
  const top = s.h - r * 0.7;
  s.main.surface(SURFACE.metal, scaleRgb(shell, 0.6));
  s.main.cylinder(0, 0, 0, r * 1.1, 0.2, 24);
  for (let i = 0; i < drums; i += 1) {
    const k = 1 - i * 0.12;
    const y1 = 0.2 + ((Math.max(0.6, top) - 0.2) * (i + 1)) / drums;
    volume(s, SURFACE.ribbon, circlePolygon(r * k, 26), y, y1, mixRgb(shell, s.glass, 0.3), { smooth: true, parapet: false, bay: 0.55 });
    s.main.surface(SURFACE.metal, shell);
    s.main.cylinder(0, y1 - 0.09, 0, r * k * 1.08, 0.15, 26, { bottom: true });
    lightLine(s, circlePolygon(r * k * 1.08, 26), y1 - 0.03, 0.04, 1.01);
    y = y1;
  }
  s.main.surface(SURFACE.diagrid, s.glass);
  s.main.dome(0, y + 0.06, 0, r * (1 - (drums - 1) * 0.12) * 0.97, Math.max(0.35, (s.h - y) / r), 7, 26);
  s.main.surface(SURFACE.metal, shell);
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + s.rng();
    s.main.beam([Math.cos(a) * r * 1.12, 0, Math.sin(a) * r * 1.12], [Math.cos(a) * r * 0.9, Math.max(0.6, top) * 0.9, Math.sin(a) * r * 0.9], 0.09);
  }
  const b = s.detail ?? s.main;
  b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
  b.box(0, s.h + 0.08, 0, 0.08, 0.1, 0.08);
}

function villa(s: Spec): void {
  const white = mixRgb(rgb('#f2ede2'), s.accent, 0.04);
  const terracotta = mixRgb(rgb('#b9603c'), s.accent, s.scenery ? 0 : 0.62);
  const tiers = clamp(Math.round(s.h / 2.2), 1, 6);
  const step = (s.h * 0.88) / tiers;
  for (let i = 0; i < tiers; i += 1) {
    const k = 0.98 - i * (0.42 / tiers);
    const off = (i / tiers) * s.d * 0.16;
    const poly = rectPolygon(s.w * k, s.d * k, 0, -off);
    s.main.surface(SURFACE.punched, white);
    s.main.prism(poly, i * step, (i + 1) * step, { bay: 0.62, floors: Math.max(1, Math.round(step / 0.75)), capColor: scaleRgb(white, 0.9) });
    const b = s.detail ?? s.main;
    b.surface(SURFACE.solid, white);
    b.box(0, (i + 1) * step - 0.05, s.d * k * 0.5 - off + 0.14, s.w * k * 0.9, 0.05, 0.3);
    b.surface(SURFACE.glassRail, [0.5, 0.75, 0.8]);
    b.quad([-s.w * k * 0.45, (i + 1) * step, s.d * k * 0.5 - off + 0.28], [s.w * k * 0.45, (i + 1) * step, s.d * k * 0.5 - off + 0.28], [s.w * k * 0.45, (i + 1) * step + 0.17, s.d * k * 0.5 - off + 0.28], [-s.w * k * 0.45, (i + 1) * step + 0.17, s.d * k * 0.5 - off + 0.28]);
    b.surface(SURFACE.paint, mixRgb(s.accent, [1, 1, 1], 0.25));
    b.box(-s.w * k * 0.2, i * step + step * 0.66, s.d * k * 0.5 - off + 0.1, 0.5, 0.03, 0.26);
  }
  const k = 0.98 - (tiers - 1) * (0.42 / tiers);
  const off = ((tiers - 1) / tiers) * s.d * 0.16;
  s.main.surface(SURFACE.tiles, terracotta);
  s.main.prism(rectPolygon(s.w * k * 1.1, s.d * k * 1.1, 0, -off), s.h * 0.88, s.h, { floors: 3, topScale: 0.12, bay: 0.3, capKind: SURFACE.tiles, bottom: true });
  if (!s.scenery) lightLine(s, rectPolygon(s.w * k, s.d * k, 0, -off), s.h * 0.88 - 0.07, 0.035, 1.02);
}

function chalet(s: Spec): void {
  const timber = mixRgb(rgb(pick(s.rng, ['#7a4e30', '#8a5b38', '#694228'])), s.accent, s.scenery ? 0 : 0.42);
  const stone = rgb('#8d8a86');
  const wallH = s.h * (s.h > 8 ? 0.84 : 0.62);
  const w = s.w * 0.88;
  const d = s.d * 0.84;
  s.main.surface(SURFACE.lancet, stone);
  s.main.prism(rectPolygon(w * 1.04, d * 1.04), 0, Math.min(0.7, wallH * 0.3), { bay: 0.6, floors: 1 });
  s.main.surface(SURFACE.punched, timber);
  s.main.prism(rectPolygon(w, d), Math.min(0.7, wallH * 0.3), wallH, { bay: 0.55, floors: floorsIn(s, wallH * 0.75), cap: false });
  const over = 1.24;
  const snow: Color3 = [0.86, 0.9, 0.95];
  const x = (w * over) / 2;
  const z = (d * over) / 2;
  const eave = wallH - (s.h - wallH) * 0.22;
  for (const [t, dy, tint] of [[SURFACE.solid, 0, scaleRgb(timber, 0.6)], [SURFACE.solid, 0.07, snow]] as Array<[SurfaceKind, number, Color3]>) {
    s.main.surface(t, tint);
    s.main.quad([-x, eave + dy, z], [x, eave + dy, z], [x, s.h + dy, 0], [-x, s.h + dy, 0]);
    s.main.quad([x, eave + dy, -z], [-x, eave + dy, -z], [-x, s.h + dy, 0], [x, s.h + dy, 0]);
    if (dy === 0) {
      s.main.quad([x, eave - 0.03, z], [-x, eave - 0.03, z], [-x, s.h - 0.03, 0], [x, s.h - 0.03, 0]);
      s.main.quad([-x, eave - 0.03, -z], [x, eave - 0.03, -z], [x, s.h - 0.03, 0], [-x, s.h - 0.03, 0]);
    }
  }
  s.main.surface(SURFACE.punched, timber);
  s.main.triangle([w / 2, wallH - 0.02, d / 2], [w / 2, wallH - 0.02, -d / 2], [w / 2, s.h - 0.05, 0]);
  s.main.triangle([-w / 2, wallH - 0.02, -d / 2], [-w / 2, wallH - 0.02, d / 2], [-w / 2, s.h - 0.05, 0]);
  s.main.surface(SURFACE.lancet, stone);
  s.main.box(w * 0.22, wallH, -d * 0.2, 0.22, s.h - wallH + 0.35, 0.22, { capKind: SURFACE.roof });
  const b = s.detail ?? s.main;
  b.surface(SURFACE.solid, scaleRgb(timber, 0.8));
  const fl = clamp(Math.round(wallH / 1.3), 1, 14);
  for (let i = 1; i <= fl; i += 1) {
    const y = (wallH * i) / (fl + 0.6);
    b.box(w / 2 + 0.13, y, 0, 0.26, 0.04, d * 0.8);
    b.box(w / 2 + 0.25, y + 0.14, 0, 0.025, 0.03, d * 0.8);
  }
  if (!s.scenery) {
    s.main.surface(SURFACE.accentLight, s.accent);
    s.main.beam([x + 0.01, eave, z], [x + 0.01, s.h, 0], 0.035);
    s.main.beam([x + 0.01, eave, -z], [x + 0.01, s.h, 0], 0.035);
  }
}

function voxelTower(s: Spec): void {
  const block = 0.62;
  const levels = clamp(Math.round(s.h / (block * 3)), 1, 12);
  const step = s.h / levels;
  const body = mixRgb(s.wall, s.accent, 0.62);
  for (let i = 0; i < levels; i += 1) {
    const t = i / levels;
    const k = t > 0.8 ? 0.55 : t > 0.52 ? 0.76 : 0.98;
    s.main.surface(SURFACE.punched, i % 2 ? body : mixRgb(body, [1, 1, 1], 0.14));
    s.main.box(0, i * step, 0, Math.round((s.w * k) / 0.3) * 0.3, step, Math.round((s.d * k) / 0.3) * 0.3, {
      bay: 0.62,
      floors: Math.max(1, Math.round(step / 0.8)),
      capKind: SURFACE.solid,
    });
  }
  s.main.surface(SURFACE.accentLight, s.accent);
  s.main.box(0, s.h, 0, 0.3, 0.3, 0.3);
  const b = s.detail ?? s.main;
  b.surface(SURFACE.foliage, [0.16, 0.42, 0.1]);
  b.box(s.w * 0.36, s.h * 0.55, s.d * 0.36, 0.3, 0.3, 0.3);
  b.box(-s.w * 0.36, s.h * 0.82, s.d * 0.3, 0.3, 0.3, 0.3);
}

function blueprintTower(s: Spec): void {
  const ink = mixRgb(rgb('#12386b'), s.accent, 0.22);
  const levels = s.h > 8 ? 3 : 2;
  let y = 0;
  for (let i = 0; i < levels; i += 1) {
    const k = 0.98 - i * 0.2;
    const y1 = i === levels - 1 ? s.h : y + (s.h / levels) * (1.25 - i * 0.2);
    s.main.surface(SURFACE.blueprint, ink);
    s.main.prism(rectPolygon(s.w * k, s.d * k), y, y1, { bay: 0.62, floors: floorsIn(s, y1 - y), capKind: SURFACE.blueprint });
    lightLine(s, rectPolygon(s.w * k, s.d * k), y1 - 0.05, 0.05);
    y = y1;
  }
  const b = s.detail ?? s.main;
  b.surface(SURFACE.lamp, rgb('#bfe3ff'));
  // Dimension lines.
  b.box(s.w * 0.62, 0, 0, 0.018, s.h, 0.018);
  b.box(s.w * 0.62, s.h, 0, 0.24, 0.018, 0.018);
  b.box(s.w * 0.62, 0.02, 0, 0.24, 0.018, 0.018);
}

// ---------------------------------------------------------------------------------------------

type Generator = (s: Spec) => void;

const LOW: Generator[] = [brickBlock, sawtoothLoft, campusBlock, stackedBoxes, residentialTower, roundTower];
const MID: Generator[] = [setbackTower, residentialTower, brickBlock, stackedBoxes, decoTower, roundTower, twinTower];
const TALL: Generator[] = [setbackTower, twistTower, decoTower, diagridTower, twinTower, roundTower, residentialTower];

const THEMED: Partial<Record<BuildingStyleVariant, Generator>> = {
  pagoda_spire: pagoda,
  cyber_monolith: cyberMonolith,
  dome_habitat: domeHabitat,
  castle_keep: castle,
  coastal_villa: villa,
  alpine_chalet: chalet,
  voxel_block: voxelTower,
  minimal_prism: minimalPrism,
  blueprint_wire: blueprintTower,
};

const DISTRICT_ORDER: DistrictId[] = [
  'typescript', 'javascript', 'python', 'rust', 'go', 'java', 'cpp', 'web', 'devops', 'docs', 'uncategorized',
];

/**
 * Walks through the silhouette pool inside a district, so neighbours never share a model, while a
 * newly created repository (always appended) cannot change the look of existing ones.
 */
export function silhouetteIndex(districtId: DistrictId, indexInDistrict: number): number {
  return Math.max(0, DISTRICT_ORDER.indexOf(districtId)) * 3 + indexInDistrict;
}

function chooseGenerator(style: BuildingStyleVariant, height: number, seed: number): Generator {
  const themed = THEMED[style];
  if (themed) return themed;
  if (style === 'stepped_campus') return height < 5 ? campusBlock : seed % 2 ? decoTower : setbackTower;
  if (style === 'industrial_loft') return height < 6 ? (seed % 2 ? sawtoothLoft : brickBlock) : seed % 3 ? brickBlock : residentialTower;
  const pool = height < 4.6 ? LOW : height < 11.5 ? MID : TALL;
  return pool[seed % pool.length]!;
}

const STYLE_OVERRIDES: Record<
  Exclude<CityCustomization['buildingStyleOverride'], 'theme_default'>,
  BuildingStyleVariant
> = {
  modern: 'modern_tower',
  stepped: 'stepped_campus',
  minimal: 'minimal_prism',
  voxel: 'voxel_block',
};

export function resolveBuildingStyle(
  building: Pick<CityBuilding, 'styleVariant'>,
  theme: ThemeManifest,
  override: CityCustomization['buildingStyleOverride'] = 'theme_default',
): BuildingStyleVariant {
  if (override !== 'theme_default') return STYLE_OVERRIDES[override];
  return theme.buildingDefaults.styleVariant ?? building.styleVariant;
}

function makeSpec(
  w: number,
  d: number,
  h: number,
  floors: number,
  rng: () => number,
  accent: Color3,
  theme: ThemeManifest,
  main: GeometryBuilder,
  detail: GeometryBuilder | null,
  scenery: boolean,
): Spec {
  const minimal = theme.buildingDefaults.styleVariant === 'minimal_prism';
  const base = rgb(minimal ? theme.palette.building : pick(rng, NEUTRAL_WALLS));
  const wall = scenery ? mixRgb(base, rgb(theme.palette.buildingSecondary), 0.25) : mixRgb(base, accent, minimal ? 0.2 : 0.16);
  const glass = scenery
    ? mixRgb(rgb(pick(rng, GLASSES)), rgb(theme.palette.buildingSecondary), 0.15)
    : mixRgb(rgb(pick(rng, GLASSES)), accent, 0.55);
  return {
    w,
    d,
    h,
    floors,
    rng,
    accent,
    wall,
    glass,
    dark: [0.06, 0.065, 0.07],
    roof: rgb('#77777a'),
    theme,
    main,
    detail,
    scenery,
  };
}

export interface RepositoryGeometryOptions {
  theme: ThemeManifest;
  styleOverride?: CityCustomization['buildingStyleOverride'];
  /** Generate balconies, fins, rooftop plant… into the separate, distance-culled batch. */
  withDetail: boolean;
  showDecorations: boolean;
  /** Position in the district, see `silhouetteIndex`. */
  silhouette?: number;
}

/** Adds one repository building to a massing batch (always visible) and a detail batch (LOD). */
export function addRepositoryBuilding(
  building: CityBuilding,
  row: number,
  main: GeometryBuilder,
  detail: GeometryBuilder | null,
  options: RepositoryGeometryOptions,
): void {
  const seed = hashText(building.repoId || building.id);
  const rng = seededRandom(seed);
  let accent = rgb(building.color || options.theme.palette.building);
  // Keep very dark / very pale language colours readable as light.
  const peak = Math.max(...accent, 0.02);
  if (peak < 0.22) accent = scaleRgb(accent, 0.22 / peak);
  if (building.isArchived) accent = mixRgb(accent, [0.24, 0.27, 0.26], 0.72);
  if (!building.activityDataAvailable) accent = mixRgb(accent, [0.3, 0.33, 0.33], 0.28);

  const target = options.withDetail ? detail : null;
  for (const b of [main, target]) {
    if (!b) continue;
    b.place(building.position.x, 0, building.position.z);
    b.seed = (seed % 997) / 997;
    b.building = row;
  }
  const { width: w, depth: d } = building.footprint;
  const spec = makeSpec(w, d, building.height, building.floors, rng, accent, options.theme, main, target, false);
  if (building.isArchived) {
    // Weathered patina for archived repositories.
    spec.wall = mixRgb(spec.wall, rgb('#7d857d'), 0.6);
    spec.glass = mixRgb(spec.glass, rgb('#59625f'), 0.65);
  }
  const style = resolveBuildingStyle(building, options.theme, options.styleOverride);
  chooseGenerator(style, building.height, options.silhouette ?? seed >>> 7)(spec);

  // Lot paving gives every building real contact with the ground.
  main.surface(SURFACE.solid, mixRgb(rgb(options.theme.palette.groundSecondary), [0.42, 0.41, 0.39], 0.7));
  main.box(0, -0.05, 0, w + 0.5, 0.09, d + 0.5);

  if (!options.showDecorations) return;

  // Forks → annexe pavilions wrapped around the base.
  const annexes = Math.min(6, building.satelliteCount);
  for (let i = 0; i < annexes; i += 1) {
    const side = i % 4;
    const slide = i < 4 ? 0.3 : -0.3;
    const x = side === 0 ? w * slide : side === 1 ? w / 2 + 0.24 : side === 2 ? -w * slide : -w / 2 - 0.24;
    const z = side === 0 ? d / 2 + 0.24 : side === 1 ? -d * slide : side === 2 ? -d / 2 - 0.24 : d * slide;
    main.surface(SURFACE.storefront, spec.wall);
    main.box(x, 0, z, 0.44, 0.5, 0.44, { bay: 0.22, capKind: SURFACE.roof });
    main.surface(SURFACE.accentLight, accent);
    main.box(x, 0.5, z, 0.48, 0.035, 0.48);
  }
  // Open issues → amber service pylon.
  if (building.hasInfrastructurePylon) {
    const x = -w / 2 - 0.16;
    const z = -d / 2 - 0.16;
    main.surface(SURFACE.metal, [0.2, 0.21, 0.22]);
    main.box(x, 0, z, 0.06, 1.05, 0.06);
    main.box(x, 0, z, 0.2, 0.22, 0.2);
    main.surface(SURFACE.lamp, [1, 0.5, 0.08]);
    main.box(x, 1.05, z, 0.12, 0.14, 0.12);
  }
}

export interface SceneryVariant {
  geometry: THREE.BufferGeometry;
  /** Footprint the variant was modelled at. */
  size: number;
  height: number;
}

/**
 * Reusable neutral buildings for the surrounding blocks, rendered through InstancedMesh.
 * Variants are modelled at real floor heights, so instances only need marginal scaling.
 */
export function buildSceneryVariants(theme: ThemeManifest, withDetail: boolean): SceneryVariant[] {
  const style = theme.buildingDefaults.styleVariant;
  const heights = [1.1, 1.5, 1.9, 2.4, 2.9, 3.5, 4.2, 5, 6, 7.2, 8.6, 10.2, 12, 14];
  return heights.map((h, i) => {
    const main = new GeometryBuilder();
    const rng = seededRandom(`scenery:${style}:${i}`);
    main.seed = (i * 0.137) % 1;
    const size = h < 5 ? 2.2 : 2.7;
    const spec = makeSpec(size, size * (0.84 + rng() * 0.16), h, Math.max(1, Math.round(h * 1.6)), rng, rgb('#ffd9a0'), theme, main, withDetail ? main : null, true);
    if (THEMED[style]) {
      spec.accent = mixRgb(rgb(theme.palette.accent), [0.4, 0.4, 0.4], 0.5);
      THEMED[style]!(spec);
    } else {
      // Backdrop blocks are repeated hundreds of times, so the light version sticks to flat-faced models.
      const low = [brickBlock, sawtoothLoft, campusBlock, stackedBoxes, residentialTower];
      const tall = withDetail
        ? [setbackTower, residentialTower, decoTower, brickBlock, stackedBoxes, roundTower]
        : [stackedBoxes, residentialTower, decoTower, brickBlock];
      const pool = h < 4.6 ? low : tall;
      pool[i % pool.length]!(spec);
    }
    return { geometry: main.build(), size, height: h };
  });
}
