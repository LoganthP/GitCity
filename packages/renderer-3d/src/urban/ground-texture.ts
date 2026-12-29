import type { Color } from 'three';
import type { Rect, Vec2 } from './math.js';
import { distanceToRect, expandRect, samplePath } from './math.js';
import type { UrbanLayout } from './layout.js';

type Ctx = CanvasRenderingContext2D;

/** Fill styles per ground class: either channel-coded for the terrain shader, or real colours for GLB export. */
export interface GroundInk {
  background: string;
  paving: string;
  plaza: string;
  asphalt: string;
  marking: string;
}

export const MASK_INK: GroundInk = {
  background: '#000000',
  paving: '#00a000',
  plaza: '#00ff00',
  asphalt: '#ff0000',
  marking: '#ff00ff',
};

export function albedoInk(colors: { grass: Color; paving: Color; asphalt: Color; marking: Color }): GroundInk {
  const css = (c: Color): string => `#${c.getHexString()}`;
  return {
    background: css(colors.grass),
    paving: css(colors.paving),
    plaza: css(colors.paving),
    asphalt: css(colors.asphalt),
    marking: css(colors.marking),
  };
}

function canvasFor(size: number): { canvas: HTMLCanvasElement; ctx: Ctx } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

function trace(ctx: Ctx, points: Vec2[], closed: boolean): void {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.z) : ctx.lineTo(p.x, p.z)));
  if (closed) ctx.closePath();
}

const fillRect = (ctx: Ctx, r: Rect): void => ctx.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);

/** Paints the street plan into a square canvas covering `area`. All junctions merge naturally. */
export function paintStreets(
  layout: UrbanLayout,
  area: Rect,
  size: number,
  ink: GroundInk,
  options: { roads: boolean; park: boolean; parkEntranceX: number },
): HTMLCanvasElement | null {
  const made = canvasFor(size);
  if (!made) return null;
  const { canvas, ctx } = made;
  const scale = size / (area.maxX - area.minX);
  ctx.fillStyle = ink.background;
  ctx.fillRect(0, 0, size, size);
  ctx.setTransform(scale, 0, 0, scale, -area.minX * scale, -area.minZ * scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const fine = scale > 14;

  // Paved ground.
  ctx.fillStyle = ink.paving;
  for (const d of layout.districtPads) {
    ctx.beginPath();
    ctx.roundRect(d.minX, d.minZ, d.maxX - d.minX, d.maxZ - d.minZ, 1.1);
    ctx.fill();
  }
  for (const r of layout.repoPads) fillRect(ctx, r);
  for (const l of layout.infill) fillRect(ctx, { minX: l.x - l.size / 2 - 0.4, maxX: l.x + l.size / 2 + 0.4, minZ: l.z - l.size / 2 - 0.4, maxZ: l.z + l.size / 2 + 0.4 });
  for (const l of layout.skyline) fillRect(ctx, { minX: l.x - l.size / 2 - 0.25, maxX: l.x + l.size / 2 + 0.25, minZ: l.z - l.size / 2 - 0.25, maxZ: l.z + l.size / 2 + 0.25 });
  if (options.roads) {
    ctx.strokeStyle = ink.paving;
    for (const s of layout.streets) {
      ctx.lineWidth = s.width + 1.5;
      trace(ctx, s.points, s.closed);
      ctx.stroke();
    }
  }
  if (options.park && layout.parkRect) {
    // Tree-lined promenade from the boulevard to the calendar park.
    ctx.fillStyle = ink.plaza;
    fillRect(ctx, { minX: options.parkEntranceX - 1.1, maxX: options.parkEntranceX + 1.1, minZ: layout.core.maxZ, maxZ: layout.parkRect.minZ + 1 });
    ctx.fillStyle = ink.paving;
    ctx.beginPath();
    const p = expandRect(layout.parkRect, 0.9);
    ctx.roundRect(p.minX, p.minZ, p.maxX - p.minX, p.maxZ - p.minZ, 1.6);
    ctx.fill();
  }
  if (layout.shorelines[0]) {
    ctx.strokeStyle = ink.plaza;
    ctx.lineWidth = 5.2;
    for (const s of layout.shorelines) {
      trace(ctx, s, false);
      ctx.stroke();
    }
  }

  // Civic plaza with radial inlays.
  ctx.fillStyle = ink.plaza;
  ctx.beginPath();
  ctx.arc(0, 0, layout.roundabout ? layout.roundabout.radius : 7, 0, Math.PI * 2);
  ctx.fill();
  if (fine) {
    ctx.strokeStyle = ink.paving;
    ctx.lineWidth = 0.3;
    for (const r of [2.7, 5, 7.6]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 2.7, Math.sin(a) * 2.7);
      ctx.lineTo(Math.cos(a) * 7.6, Math.sin(a) * 7.6);
      ctx.stroke();
    }
  }
  if (!options.roads) return canvas;

  // Carriageways, narrow first so the boulevard keeps clean kerbs.
  ctx.strokeStyle = ink.asphalt;
  ctx.lineCap = 'butt';
  const order = [...layout.streets].sort((a, b) => a.width - b.width);
  for (const s of order) {
    ctx.lineWidth = s.width;
    trace(ctx, s.points, s.closed);
    ctx.stroke();
  }
  if (!fine) return canvas;

  // Lane markings.
  ctx.strokeStyle = ink.marking;
  const boulevard = layout.streets.find((s) => s.kind === 'boulevard');
  const line = (points: Vec2[], closed: boolean, width: number, dash: number[]): void => {
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    trace(ctx, points, closed);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  for (const s of layout.streets) {
    if (s.kind === 'boulevard') {
      const shift = (o: number): Vec2[] =>
        s.points.map((p, i) => {
          const a = s.points[(i - 1 + s.points.length) % s.points.length]!;
          const b = s.points[(i + 1) % s.points.length]!;
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          return { x: p.x - ((b.z - a.z) / len) * o, z: p.z + ((b.x - a.x) / len) * o };
        });
      line(shift(0.045), true, 0.035, []);
      line(shift(-0.045), true, 0.035, []);
      for (const o of [0.65, -0.65]) line(shift(o), true, 0.035, [0.6, 0.7]);
      for (const o of [1.27, -1.27]) line(shift(o), true, 0.03, []);
    } else if (s.id !== 'roundabout') {
      line(s.points, false, 0.04, s.kind === 'local' ? [0.4, 0.7] : [0.6, 0.55]);
    }
  }
  // Wipe markings inside junctions, then add stop lines and zebra crossings.
  const zebra = (x: number, z: number, dx: number, dz: number, width: number): void => {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(Math.atan2(dz, dx));
    ctx.fillStyle = ink.asphalt;
    ctx.fillRect(-0.55, -width / 2 + 0.03, 1.1, width - 0.06);
    ctx.fillStyle = ink.marking;
    const bars = Math.round(width / 0.24);
    for (let i = 0; i < bars; i += 1) {
      ctx.fillRect(-0.32, -width / 2 + ((i + 0.24) * width) / bars, 0.64, (width / bars) * 0.52);
    }
    ctx.restore();
  };
  for (const s of layout.streets) {
    if (s.kind === 'boulevard' || s.id === 'roundabout') continue;
    const samples = samplePath(s.points, 0.35);
    const first = samples[0];
    const last = samples[samples.length - 1];
    for (const [end, list] of [[first, samples], [last, [...samples].reverse()]] as const) {
      if (!end || !boulevard) continue;
      const nearBoulevard = boulevard.points.some((q) => Math.hypot(q.x - end.x, q.z - end.z) < 2);
      const nearRing = layout.roundabout && Math.abs(Math.hypot(end.x, end.z) - layout.roundabout.radius) < 0.6 && s.kind === 'avenue';
      const gap = nearBoulevard ? boulevard.width / 2 : nearRing ? layout.roundabout!.width / 2 : 0;
      if (!gap) continue;
      ctx.fillStyle = ink.asphalt;
      ctx.beginPath();
      ctx.arc(end.x, end.z, gap * 0.98, 0, Math.PI * 2);
      if (!nearBoulevard) ctx.fill();
      const at = list[Math.round((gap + 0.55) / 0.35)];
      if (at) zebra(at.x, at.z, at.dx, at.dz, s.width);
    }
  }
  if (boulevard) {
    for (const p of samplePath(boulevard.points, 17, true, 8)) zebra(p.x, p.z, p.dx, p.dz, boulevard.width);
  }
  return canvas;
}

/** Bakes the warm pools under street lamps and the spill from shopfronts into one additive map. */
export function paintLightPools(layout: UrbanLayout, area: Rect, size: number, lamp: string, spill: string): HTMLCanvasElement | null {
  const made = canvasFor(size);
  if (!made) return null;
  const { canvas, ctx } = made;
  const scale = size / (area.maxX - area.minX);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.setTransform(scale, 0, 0, scale, -area.minX * scale, -area.minZ * scale);
  ctx.globalCompositeOperation = 'lighter';
  const pool = (x: number, z: number, r: number, color: string, alpha: number): void => {
    const g = ctx.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, color);
    g.addColorStop(0.35, `${color}90`);
    g.addColorStop(1, `${color}00`);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, z - r, r * 2, r * 2);
  };
  for (const l of layout.lamps) pool(l.x + Math.sin(l.yaw) * 0.36, l.z + Math.cos(l.yaw) * 0.36, 3, lamp, 0.95);
  for (const r of layout.repoPads) {
    const x = (r.minX + r.maxX) / 2;
    const z = (r.minZ + r.maxZ) / 2;
    pool(x, z, (r.maxX - r.minX) * 0.95, spill, 0.6);
  }
  for (const l of layout.infill) pool(l.x, l.z, l.size * 0.95, spill, 0.4);
  for (const l of layout.skyline) if (distanceToRect(area, l.x, l.z) < 1) pool(l.x, l.z, l.size * 0.9, spill, 0.4);
  pool(0, 0, 6, lamp, 0.7);
  return canvas;
}
