import { getThemeById } from '@gitcity/theme-sdk';
import {
  getLevelColor,
  resolveParkBackgroundColors,
  type ContributionParkExportSpec,
  type ParkBackgroundStyle,
} from './contribution-park.js';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [120, 140, 140];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function scaleRgb(rgb: [number, number, number], f: number): [number, number, number] {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * f))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * f))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * f))),
  ];
}

function fillQuadRgba(
  buf: Uint8Array,
  w: number,
  h: number,
  pts: Array<[number, number]>,
  rgb: [number, number, number],
) {
  let minY = h - 1;
  let maxY = 0;
  for (const [, y] of pts) {
    if (y < minY) minY = Math.floor(y);
    if (y > maxY) maxY = Math.ceil(y);
  }
  minY = Math.max(0, minY);
  maxY = Math.min(h - 1, maxY);

  const n = pts.length;
  const xs: number[] = [];
  for (let y = minY; y <= maxY; y += 1) {
    xs.length = 0;
    const scanY = y + 0.5;
    for (let i = 0; i < n; i += 1) {
      const [x0, y0] = pts[i]!;
      const [x1, y1] = pts[(i + 1) % n]!;
      if ((y0 <= scanY && y1 > scanY) || (y1 <= scanY && y0 > scanY)) {
        xs.push(x0 + ((scanY - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k < xs.length - 1; k += 2) {
      const xStart = Math.max(0, Math.ceil(xs[k]!));
      const xEnd = Math.min(w - 1, Math.floor(xs[k + 1]!));
      for (let x = xStart; x <= xEnd; x += 1) {
        const off = (y * w + x) * 4;
        buf[off] = rgb[0];
        buf[off + 1] = rgb[1];
        buf[off + 2] = rgb[2];
        buf[off + 3] = 255;
      }
    }
  }
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  const crcVal = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crcVal, false);
  return chunk;
}

/**
 * Encodes a static PNG snapshot of the isometric Contribution Calendar Park.
 * Uses Node's built-in `zlib.deflateSync` when running server-side/CLI so zero native dependencies are required.
 */
export async function renderContributionParkToPngNode(
  spec: ContributionParkExportSpec,
  options: { width?: number; height?: number; themeId?: string; background?: ParkBackgroundStyle } = {},
): Promise<Uint8Array> {
  const { deflateSync } = await import('node:zlib');
  const width = Math.min(1600, Math.max(480, Math.round(options.width ?? 960)));
  const height = Math.min(600, Math.max(160, Math.round(options.height ?? 240)));
  const theme = getThemeById(options.themeId ?? 'emerald');
  const bg = resolveParkBackgroundColors(theme, options.background ?? 'theme');

  const rgba = new Uint8Array(width * height * 4);
  const topRgb = hexToRgb(bg.skyTop);
  const botRgb = hexToRgb(bg.skyBottom);

  for (let y = 0; y < height; y += 1) {
    const t = y / Math.max(1, height - 1);
    const r = Math.round(topRgb[0] + (botRgb[0] - topRgb[0]) * t);
    const g = Math.round(topRgb[1] + (botRgb[1] - topRgb[1]) * t);
    const b = Math.round(topRgb[2] + (botRgb[2] - topRgb[2]) * t);
    const a = bg.transparent ? 0 : 255;
    for (let x = 0; x < width; x += 1) {
      const off = (y * width + x) * 4;
      rgba[off] = r;
      rgba[off + 1] = g;
      rgba[off + 2] = b;
      rgba[off + 3] = a;
    }
  }

  const weeksCount = Math.max(52, spec.maxWeekIndex + 1);
  const cos = 0.88;
  const sin = 0.42;
  const midW = (weeksCount - 1) / 2;
  const midD = 3;
  const stepX = (width * 0.78) / ((weeksCount + 9) * cos);
  const stepY = (height * 0.64) / ((weeksCount + 9) * sin);
  const scale = Math.min(stepX, stepY);
  const originX = width * 0.52;
  const originY = height * 0.58;

  const project = (wx: number, wy: number, wz: number): [number, number] => {
    const gx = wx - midW;
    const gz = wz - midD;
    return [
      originX + (gx - gz) * cos * scale,
      originY + (gx + gz) * sin * scale - wy * scale * 2.4,
    ];
  };

  const pad = 1.4;
  const parkRgb = hexToRgb(theme.palette.parkBase);
  const b00 = project(-pad, 0, -pad);
  const b10 = project(weeksCount - 1 + pad, 0, -pad);
  const b11 = project(weeksCount - 1 + pad, 0, 6 + pad);
  const b01 = project(-pad, 0, 6 + pad);
  const d10 = project(weeksCount - 1 + pad, -0.65, -pad);
  const d11 = project(weeksCount - 1 + pad, -0.65, 6 + pad);
  const d01 = project(-pad, -0.65, 6 + pad);

  fillQuadRgba(rgba, width, height, [b01, b11, d11, d01], scaleRgb(parkRgb, 0.78));
  fillQuadRgba(rgba, width, height, [b11, b10, d10, d11], scaleRgb(parkRgb, 0.65));
  fillQuadRgba(rgba, width, height, [b00, b10, b11, b01], parkRgb);

  const sortedTiles = [...spec.tiles].sort(
    (a, b) => a.weekIndex + a.weekday - (b.weekIndex + b.weekday),
  );
  const half = 0.39;
  for (const tile of sortedTiles) {
    const h = tile.count === 0 ? 0.16 : Math.min(3.6, 0.32 + Math.log1p(tile.count) * 0.9);
    const rgb = hexToRgb(getLevelColor(theme, tile.level));
    const wx = tile.weekIndex;
    const wz = tile.weekday;
    const t00 = project(wx - half, h, wz - half);
    const t10 = project(wx + half, h, wz - half);
    const t11 = project(wx + half, h, wz + half);
    const t01 = project(wx - half, h, wz + half);
    const f01 = project(wx - half, 0, wz + half);
    const f11 = project(wx + half, 0, wz + half);
    const f10 = project(wx + half, 0, wz - half);
    fillQuadRgba(rgba, width, height, [f01, f11, t11, t01], scaleRgb(rgb, 0.9));
    fillQuadRgba(rgba, width, height, [f11, f10, t10, t11], scaleRgb(rgb, 0.72));
    fillQuadRgba(rgba, width, height, [t00, t10, t11, t01], scaleRgb(rgb, 1.12));
  }

  // Raw scanlines with filter byte 0
  const stride = width * 4 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1);
  }
  const compressed = deflateSync(raw);

  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = makeChunk('IHDR', ihdr);
  const c2 = makeChunk('IDAT', compressed);
  const c3 = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let offset = 0;
  for (const part of [sig, c1, c2, c3]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
