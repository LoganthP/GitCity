import { getThemeById, hasTheme } from '@gitcity/theme-sdk';
import {
  getLevelColor,
  mixContributionColor,
  resolveParkBackgroundColors,
  validContributionColor,
  type ContributionParkExportSpec,
  type ParkAnimationStyle,
  type ParkBackgroundStyle,
} from './contribution-park.js';

export interface ParkGifExportOptions {
  width?: number;
  height?: number;
  themeId?: string;
  animationStyle?: ParkAnimationStyle;
  background?: ParkBackgroundStyle;
  accentColor?: string;
  durationSec?: number;
  fps?: number;
  showLabels?: boolean;
  showStats?: boolean;
  showBranding?: boolean;
}

export interface EncodedGifResult {
  bytes: Uint8Array;
  width: number;
  height: number;
  frameCount: number;
  durationMs: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [120, 140, 140];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function scaleRgb(rgb: [number, number, number], factor: number): [number, number, number] {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * factor))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * factor))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * factor))),
  ];
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

// Compact 5x7 uppercase/ASCII bitmap glyphs for stats & labels without external fonts
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '@': ['01110', '10001', '10111', '10101', '10110', '10000', '01110'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawBitmapText(
  buf: Uint8Array,
  bufW: number,
  bufH: number,
  text: string,
  startX: number,
  startY: number,
  colorIdx: number,
  scale = 1,
) {
  const upper = text.toUpperCase();
  let cx = Math.round(startX);
  const cy = Math.round(startY);
  for (let i = 0; i < upper.length; i += 1) {
    const ch = upper[i]!;
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' ']!;
    for (let row = 0; row < 7; row += 1) {
      const line = glyph[row]!;
      for (let col = 0; col < 5; col += 1) {
        if (line[col] !== '1') continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            const px = cx + col * scale + sx;
            const py = cy + row * scale + sy;
            if (px >= 0 && px < bufW && py >= 0 && py < bufH) {
              buf[py * bufW + px] = colorIdx;
            }
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

function fillQuadIndexed(
  buf: Uint8Array,
  w: number,
  h: number,
  pts: Array<[number, number]>,
  colorIdx: number,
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
      const rowOff = y * w;
      for (let x = xStart; x <= xEnd; x += 1) {
        buf[rowOff + x] = colorIdx;
      }
    }
  }
}

function drawRoundedRectIndexed(
  buf: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  rw: number,
  rh: number,
  fillIdx: number,
  borderIdx: number,
) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(w - 1, Math.round(x + rw));
  const y1 = Math.min(h - 1, Math.round(y + rh));
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const onBorder = px === x0 || px === x1 || py === y0 || py === y1;
      buf[py * w + px] = onBorder ? borderIdx : fillIdx;
    }
  }
}

/**
 * Pure TypeScript GIF89a LZW compressor.
 * Produces compact, compliant, looping animated GIF binaries in both Node.js and browsers.
 */
function encodeLzwPixels(indices: Uint8Array, minCodeSize = 7): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;

  const out: number[] = [];
  let bitBuf = 0;
  let bitLen = 0;

  const emitCode = (code: number, size: number) => {
    bitBuf |= code << bitLen;
    bitLen += size;
    while (bitLen >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitLen -= 8;
    }
  };

  // Flat dictionary keyed by (prefix << 8) | suffix -> code
  const table = new Int32Array(4096 * 256);
  const resetTable = () => {
    table.fill(-1);
  };

  resetTable();
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;

  emitCode(clearCode, codeSize);

  if (indices.length === 0) {
    emitCode(eoiCode, codeSize);
    if (bitLen > 0) out.push(bitBuf & 0xff);
    return new Uint8Array(out);
  }

  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i += 1) {
    const ch = indices[i]!;
    const key = (prefix << 8) | ch;
    const hit = table[key]!;
    if (hit !== -1) {
      prefix = hit;
    } else {
      emitCode(prefix, codeSize);
      if (nextCode < 4096) {
        table[key] = nextCode;
        nextCode += 1;
        if (nextCode - 1 >= 1 << codeSize && codeSize < 12) {
          codeSize += 1;
        }
      } else {
        emitCode(clearCode, codeSize);
        resetTable();
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = ch;
    }
  }

  emitCode(prefix, codeSize);
  emitCode(eoiCode, codeSize);
  if (bitLen > 0) out.push(bitBuf & 0xff);

  // Chunk into <=255 byte GIF sub-blocks
  const blocks: number[] = [minCodeSize];
  for (let i = 0; i < out.length; i += 255) {
    const end = Math.min(out.length, i + 255);
    blocks.push(end - i);
    for (let j = i; j < end; j += 1) blocks.push(out[j]!);
  }
  blocks.push(0); // block terminator
  return new Uint8Array(blocks);
}

function writeU16LE(arr: number[], v: number) {
  arr.push(v & 0xff, (v >> 8) & 0xff);
}

/**
 * Generates an animated isometric Contribution Park GIF89a image (and static RGBA frame helper).
 */
export function renderContributionParkToGif(
  spec: ContributionParkExportSpec,
  options: ParkGifExportOptions = {},
): EncodedGifResult {
  const width = Math.min(1600, Math.max(480, Math.round(options.width ?? 960)));
  const height = Math.min(600, Math.max(160, Math.round(options.height ?? 240)));
  const theme = getThemeById(options.themeId ?? 'emerald');
  const animStyle: ParkAnimationStyle = options.animationStyle ?? 'wave';
  const bgStyle: ParkBackgroundStyle = options.background ?? 'theme';
  const durationSec = Math.min(8, Math.max(3, options.durationSec ?? 5.5));
  const fps = Math.min(20, Math.max(8, Math.round(options.fps ?? 12)));
  const frameCount = Math.max(12, Math.round(durationSec * fps));
  const delayCs = Math.max(4, Math.round(100 / fps));
  const showLabels = options.showLabels ?? true;
  const showStats = options.showStats ?? true;
  const showBranding = options.showBranding ?? true;

  const paletteBg = resolveParkBackgroundColors(theme, bgStyle === 'transparent' ? 'theme' : bgStyle);

  // Build compact 128-color Global Color Table (2^7 = 128 -> minCodeSize 7)
  const gct: Array<[number, number, number]> = [];
  const pushColor = (rgb: [number, number, number]): number => {
    const idx = gct.length;
    gct.push(rgb);
    return idx;
  };

  // 0..15: sky gradient stops
  const skyTopRgb = hexToRgb(paletteBg.skyTop);
  const skyBotRgb = hexToRgb(paletteBg.skyBottom);
  const skyIndices: number[] = [];
  for (let i = 0; i < 16; i += 1) {
    skyIndices.push(pushColor(lerpRgb(skyTopRgb, skyBotRgb, i / 15)));
  }

  // 16..20: park base & terrace
  const parkRgb = hexToRgb(theme.palette.parkBase);
  const parkTopIdx = pushColor(parkRgb);
  const parkLeftIdx = pushColor(scaleRgb(parkRgb, 0.78));
  const parkRightIdx = pushColor(scaleRgb(parkRgb, 0.65));
  const accentRgb = hexToRgb(theme.palette.accent);
  const accentIdx = pushColor(accentRgb);
  const cardBgIdx = pushColor(hexToRgb(paletteBg.cardBg));
  const textIdx = pushColor(hexToRgb(paletteBg.textColor));
  const goldRgb = hexToRgb('#E7B86A');
  const goldIdx = pushColor(goldRgb);

  // 23..37: 5 quartiles x 3 shaded faces (top, left, right)
  const levels: Array<'NONE' | 'FIRST_QUARTILE' | 'SECOND_QUARTILE' | 'THIRD_QUARTILE' | 'FOURTH_QUARTILE'> = [
    'NONE',
    'FIRST_QUARTILE',
    'SECOND_QUARTILE',
    'THIRD_QUARTILE',
    'FOURTH_QUARTILE',
  ];
  const levelFaceIdx: Record<string, { top: number; left: number; right: number }> = {};
  const customAccent = validContributionColor(options.accentColor) ? options.accentColor : null;
  for (const lvl of levels) {
    const rawHex = getLevelColor(theme, lvl);
    const hex =
      customAccent && lvl !== 'NONE'
        ? mixContributionColor(
            getLevelColor(theme, 'NONE'),
            customAccent,
            lvl === 'FIRST_QUARTILE' ? 1 : lvl === 'SECOND_QUARTILE' ? 2 : lvl === 'THIRD_QUARTILE' ? 3 : 4,
          )
        : rawHex;
    const baseRgb = hexToRgb(hex);
    levelFaceIdx[lvl] = {
      top: pushColor(scaleRgb(baseRgb, 1.12)),
      left: pushColor(scaleRgb(baseRgb, 0.9)),
      right: pushColor(scaleRgb(baseRgb, 0.72)),
    };
  }

  // Bright pulse variants for peak frames
  const peakTopIdx = pushColor(lerpRgb(hexToRgb(getLevelColor(theme, 'FOURTH_QUARTILE')), [255, 255, 255], 0.28));
  const peakLeftIdx = pushColor(lerpRgb(hexToRgb(getLevelColor(theme, 'THIRD_QUARTILE')), goldRgb, 0.3));

  while (gct.length < 128) gct.push([0, 0, 0]);

  // Pre-render static background frame
  const baseFrame = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const band = Math.min(15, Math.floor((y / Math.max(1, height - 1)) * 16));
    const idx = skyIndices[band]!;
    baseFrame.fill(idx, y * width, (y + 1) * width);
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
  const originY = showStats ? height * 0.62 : height * 0.56;

  const project = (wx: number, wy: number, wz: number): [number, number] => {
    const gx = wx - midW;
    const gz = wz - midD;
    return [
      originX + (gx - gz) * cos * scale,
      originY + (gx + gz) * sin * scale - wy * scale * 2.4,
    ];
  };

  // Park terrace
  const pad = 1.4;
  const b00 = project(-pad, 0, -pad);
  const b10 = project(weeksCount - 1 + pad, 0, -pad);
  const b11 = project(weeksCount - 1 + pad, 0, 6 + pad);
  const b01 = project(-pad, 0, 6 + pad);
  const d10 = project(weeksCount - 1 + pad, -0.65, -pad);
  const d11 = project(weeksCount - 1 + pad, -0.65, 6 + pad);
  const d01 = project(-pad, -0.65, 6 + pad);

  fillQuadIndexed(baseFrame, width, height, [b01, b11, d11, d01], parkLeftIdx);
  fillQuadIndexed(baseFrame, width, height, [b11, b10, d10, d11], parkRightIdx);
  fillQuadIndexed(baseFrame, width, height, [b00, b10, b11, b01], parkTopIdx);

  if (showLabels) {
    for (const m of spec.monthMarkers) {
      const [lx, ly] = project(m.weekIndex, 0.25, -1.7);
      drawBitmapText(baseFrame, width, height, m.label, lx - 8, ly - 4, textIdx, 1);
    }
    drawBitmapText(baseFrame, width, height, 'MON', project(-2.4, 0.1, 1)[0] - 16, project(-2.4, 0.1, 1)[1], textIdx, 1);
    drawBitmapText(baseFrame, width, height, 'FRI', project(-2.4, 0.1, 5)[0] - 16, project(-2.4, 0.1, 5)[1], textIdx, 1);
  }

  if (showStats) {
    const boxW = Math.min(410, width - 36);
    drawRoundedRectIndexed(baseFrame, width, height, 14, 12, boxW, 38, cardBgIdx, accentIdx);
    const titleStr = `${spec.username}${spec.year ? ` (${spec.year})` : ''} CONTRIBUTION PARK`;
    const statStr =
      spec.available && spec.totalContributions !== null
        ? `${spec.totalContributions} CONTRIBS / ${spec.activeDays} DAYS / ${spec.longestStreak}D STREAK`
        : 'CALENDAR DATA UNAVAILABLE';
    drawBitmapText(baseFrame, width, height, titleStr, 22, 18, textIdx, 1);
    drawBitmapText(baseFrame, width, height, statStr, 22, 32, accentIdx, 1);
  }

  if (showBranding) {
    drawRoundedRectIndexed(baseFrame, width, height, width - 146, height - 22, 134, 15, cardBgIdx, accentIdx);
    drawBitmapText(baseFrame, width, height, `GITCITY ${theme.id}`, width - 138, height - 18, textIdx, 1);
  }

  const sortedTiles = [...spec.tiles].sort(
    (a, b) => a.weekIndex + a.weekday - (b.weekIndex + b.weekday),
  );
  const half = 0.39;

  return encodeGifFrames(width, height, gct, frameCount, delayCs, (f, currFrame) => {
    const t = f / frameCount;
    currFrame.set(baseFrame);

    for (const tile of sortedTiles) {
      const baseH =
        tile.count === 0 ? 0.16 : Math.min(3.6, 0.32 + Math.log1p(tile.count) * 0.9);
      let animH = baseH;
      let highlight = false;

      if (tile.count > 0) {
        const phase =
          animStyle === 'rise' || animStyle === 'chronological'
            ? tile.weekIndex / Math.max(1, weeksCount)
            : (tile.weekIndex * 0.65 + tile.weekday) / Math.max(1, weeksCount * 0.65 + 7);

        if (animStyle === 'rise' || animStyle === 'chronological') {
          const reveal = (t * 1.35 - phase * 0.85) * 3.0;
          const growth = Math.max(0.08, Math.min(1, reveal));
          animH = baseH * growth;
          if (reveal > 0.8 && reveal < 1.35) highlight = true;
        } else if (animStyle === 'pulse') {
          const pulse = 0.5 + 0.5 * Math.sin((t - phase) * Math.PI * 4);
          animH = baseH * (0.9 + pulse * 0.18);
          highlight = pulse > 0.72 && tile.level === 'FOURTH_QUARTILE';
        } else {
          // Smooth isometric wave
          const wave = Math.sin((t - phase) * Math.PI * 2);
          animH = Math.max(0.18, baseH + wave * 0.42);
          highlight = wave > 0.65 && tile.level === 'FOURTH_QUARTILE';
        }
      }

      const faces = levelFaceIdx[tile.level] ?? levelFaceIdx['NONE']!;
      const topC = highlight ? peakTopIdx : faces.top;
      const leftC = highlight ? peakLeftIdx : faces.left;
      const rightC = faces.right;

      const wx = tile.weekIndex;
      const wz = tile.weekday;
      const t00 = project(wx - half, animH, wz - half);
      const t10 = project(wx + half, animH, wz - half);
      const t11 = project(wx + half, animH, wz + half);
      const t01 = project(wx - half, animH, wz + half);
      const f01 = project(wx - half, 0, wz + half);
      const f11 = project(wx + half, 0, wz + half);
      const f10 = project(wx + half, 0, wz - half);

      fillQuadIndexed(currFrame, width, height, [f01, f11, t11, t01], leftC);
      fillQuadIndexed(currFrame, width, height, [f11, f10, t10, t11], rightC);
      fillQuadIndexed(currFrame, width, height, [t00, t10, t11, t01], topC);

      if (tile.hasMonument && animH > 0.5) {
        const tip = project(wx, animH + 0.45, wz);
        const mx = Math.round(tip[0]);
        const my = Math.round(tip[1]);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const px = mx + dx;
            const py = my + dy;
            if (px >= 0 && px < width && py >= 0 && py < height) {
              currFrame[py * width + px] = goldIdx;
            }
          }
        }
      }
    }
  });
}

function encodeGifFrames(
  width: number,
  height: number,
  gct: Array<[number, number, number]>,
  frameCount: number,
  delayCs: number,
  drawFrame: (frameIndex: number, currFrame: Uint8Array) => void,
): EncodedGifResult {
  while (gct.length < 128) gct.push([0, 0, 0]);

  const gifBytes: number[] = [];
  gifBytes.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
  writeU16LE(gifBytes, width);
  writeU16LE(gifBytes, height);
  gifBytes.push(0xf6, 0x00, 0x00);

  for (let i = 0; i < 128; i += 1) {
    const [r, g, b] = gct[i]!;
    gifBytes.push(r, g, b);
  }

  gifBytes.push(
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00,
  );

  const prevFrame = new Uint8Array(width * height);
  const currFrame = new Uint8Array(width * height);

  for (let f = 0; f < frameCount; f += 1) {
    drawFrame(f, currFrame);

    let minX = 0;
    let minY = 0;
    let maxX = width - 1;
    let maxY = height - 1;
    if (f > 0) {
      minX = width;
      minY = height;
      maxX = -1;
      maxY = -1;
      for (let y = 0; y < height; y += 1) {
        const off = y * width;
        for (let x = 0; x < width; x += 1) {
          if (currFrame[off + x] !== prevFrame[off + x]) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX) {
        minX = 0;
        minY = 0;
        maxX = 0;
        maxY = 0;
      }
    }

    const subW = maxX - minX + 1;
    const subH = maxY - minY + 1;
    const subPixels = new Uint8Array(subW * subH);
    for (let y = 0; y < subH; y += 1) {
      const srcOff = (minY + y) * width + minX;
      subPixels.set(currFrame.subarray(srcOff, srcOff + subW), y * subW);
    }

    gifBytes.push(0x21, 0xf9, 0x04, 0x04);
    writeU16LE(gifBytes, delayCs);
    gifBytes.push(0x00, 0x00);

    gifBytes.push(0x2c);
    writeU16LE(gifBytes, minX);
    writeU16LE(gifBytes, minY);
    writeU16LE(gifBytes, subW);
    writeU16LE(gifBytes, subH);
    gifBytes.push(0x00);

    const lzw = encodeLzwPixels(subPixels, 7);
    for (let i = 0; i < lzw.length; i += 1) gifBytes.push(lzw[i]!);

    prevFrame.set(currFrame);
  }

  gifBytes.push(0x3b);

  return {
    bytes: new Uint8Array(gifBytes),
    width,
    height,
    frameCount,
    durationMs: frameCount * delayCs * 10,
  };
}

/**
 * Generates an animated 3D Contribution Skyline GIF89a image purely in TypeScript/Node.
 * Preserves skyline geometry, theme/background/custom-color options, stats, labels, and branding.
 */
export function renderContributionSkylineToGif(
  spec: ContributionParkExportSpec,
  options: ParkGifExportOptions = {},
): EncodedGifResult {
  const width = Math.min(1600, Math.max(480, Math.round(options.width ?? 900)));
  const height = Math.min(1000, Math.max(260, Math.round(options.height ?? Math.round(width * 0.56))));
  const requestedTheme = options.themeId ?? 'github-dark';
  const useNamedTheme =
    requestedTheme !== 'auto' && requestedTheme !== 'github' && requestedTheme !== 'github-dark' && hasTheme(requestedTheme);
  const theme = getThemeById(useNamedTheme ? requestedTheme : 'emerald');
  const animStyle: ParkAnimationStyle = options.animationStyle ?? 'wave';
  const bgStyle: ParkBackgroundStyle = options.background ?? (requestedTheme === 'github' ? 'light' : 'dark');
  const durationSec = Math.min(8, Math.max(3, options.durationSec ?? 5.5));
  const fps = Math.min(20, Math.max(8, Math.round(options.fps ?? 12)));
  const frameCount = Math.max(12, Math.round(durationSec * fps));
  const delayCs = Math.max(4, Math.round(100 / fps));
  const showLabels = options.showLabels ?? true;
  const showStats = options.showStats ?? true;
  const showBranding = options.showBranding ?? true;

  const isLight = bgStyle === 'light' || bgStyle === 'system' || (bgStyle === 'theme' && requestedTheme === 'github');
  const isNamedTheme = bgStyle === 'theme' && useNamedTheme;
  const bgColorHex = isNamedTheme
    ? theme.palette.sky
    : isLight
      ? '#ffffff'
      : '#0d1117';
  const cardBgHex = isNamedTheme ? theme.palette.ground : isLight ? '#f6f8fa' : '#161b22';
  const textHex = isNamedTheme ? theme.palette.textOnCanvas : isLight ? '#1f2328' : '#e6edf3';
  const customAccent = validContributionColor(options.accentColor) ? options.accentColor : null;
  const accentHex =
    customAccent ?? (isNamedTheme ? theme.palette.accent : isLight ? '#2da44e' : '#3fb950');

  const gct: Array<[number, number, number]> = [];
  const pushColor = (rgb: [number, number, number]): number => {
    const idx = gct.length;
    gct.push(rgb);
    return idx;
  };

  const bgIdx = pushColor(hexToRgb(bgColorHex));
  const cardBgIdx = pushColor(hexToRgb(cardBgHex));
  const borderIdx = pushColor(hexToRgb(isLight ? '#d0d7de' : '#30363d'));
  const textIdx = pushColor(hexToRgb(textHex));
  const accentIdx = pushColor(hexToRgb(accentHex));

  const githubLightLevels = ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'] as const;
  const githubDarkLevels = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'] as const;
  const levels: Array<'NONE' | 'FIRST_QUARTILE' | 'SECOND_QUARTILE' | 'THIRD_QUARTILE' | 'FOURTH_QUARTILE'> = [
    'NONE',
    'FIRST_QUARTILE',
    'SECOND_QUARTILE',
    'THIRD_QUARTILE',
    'FOURTH_QUARTILE',
  ];

  const baseZeroHex = isNamedTheme
    ? getLevelColor(theme, 'NONE')
    : isLight
      ? githubLightLevels[0]
      : githubDarkLevels[0];

  const levelFaceIdx: Record<string, { top: number; left: number; right: number }> = {};
  levels.forEach((lvl, index) => {
    const rawHex = isNamedTheme
      ? getLevelColor(theme, lvl)
      : isLight
        ? githubLightLevels[index]!
        : githubDarkLevels[index]!;
    const hex =
      customAccent && index > 0 ? mixContributionColor(baseZeroHex, customAccent, index) : rawHex;
    const rgb = hexToRgb(hex);
    levelFaceIdx[lvl] = {
      top: pushColor(rgb),
      left: pushColor(scaleRgb(rgb, 0.86)),
      right: pushColor(scaleRgb(rgb, 0.72)),
    };
  });

  const baseFrame = new Uint8Array(width * height);
  baseFrame.fill(bgIdx);

  const weeks = Math.max(1, spec.maxWeekIndex + 1);
  const tiles = spec.tiles;
  const span = width * 0.92;
  const unit = Math.min(span / (weeks * 0.9 + 7 * 0.5), height / (weeks * 0.7 + 5));
  const wxStep = { x: unit * 0.9, y: unit * 0.38 };
  const dxStep = { x: -unit * 0.5, y: unit * 0.42 };
  const maxCount = Math.max(1, ...tiles.map((t) => t.count));
  const topMargin = showLabels || showStats ? 46 : 24;
  const bottomMargin = showStats ? 70 : 28;
  const gridDepthPx = weeks * wxStep.y + 7 * dxStep.y;
  const maxBarPx = Math.max(unit * 1.5, Math.min(unit * 6.5, height - topMargin - bottomMargin - gridDepthPx));
  const originX = (width - (weeks * wxStep.x - 7 * dxStep.x)) / 2 + 7 * -dxStep.x;
  const originY = topMargin + maxBarPx;

  const project = (w: number, d: number): [number, number] => [
    originX + w * wxStep.x + d * dxStep.x,
    originY + w * wxStep.y + d * dxStep.y,
  ];

  if (showLabels) {
    const total = tiles.reduce((sum, tile) => sum + tile.count, 0);
    const heading = `${spec.username}${spec.year ? ` (${spec.year})` : ''} - ${total} CONTRIBUTIONS`;
    drawBitmapText(baseFrame, width, height, heading, 18, 14, textIdx, 1);
  }

  if (showStats) {
    const boxW = Math.min(400, width - 36);
    const total = tiles.reduce((sum, tile) => sum + tile.count, 0);
    drawRoundedRectIndexed(baseFrame, width, height, 18, height - 48, boxW, 34, cardBgIdx, borderIdx);
    const statLine =
      spec.available && spec.totalContributions !== null
        ? `${total} TOTAL / ${spec.activeDays} ACTIVE / ${spec.longestStreak}D STREAK`
        : 'CALENDAR DATA UNAVAILABLE';
    drawBitmapText(baseFrame, width, height, statLine, 26, height - 35, accentIdx, 1);
  }

  if (showBranding) {
    drawRoundedRectIndexed(baseFrame, width, height, width - 150, 10, 134, 17, cardBgIdx, borderIdx);
    drawBitmapText(baseFrame, width, height, `GITCITY SKYLINE`, width - 142, 15, accentIdx, 1);
  }

  const ordered = [...tiles].sort(
    (a, b) => a.weekIndex + a.weekday - (b.weekIndex + b.weekday) || a.weekIndex - b.weekIndex,
  );

  return encodeGifFrames(width, height, gct, frameCount, delayCs, (f, currFrame) => {
    const t = f / frameCount;
    currFrame.set(baseFrame);

    for (const tile of ordered) {
      const baseH =
        tile.count <= 0 ? unit * 0.14 : unit * 0.3 + (maxBarPx - unit * 0.3) * (tile.count / maxCount);
      let animH = baseH;

      if (tile.count > 0) {
        const phase =
          animStyle === 'chronological' || animStyle === 'rise'
            ? tile.weekIndex / Math.max(1, weeks)
            : (tile.weekIndex * 0.65 + tile.weekday) / Math.max(1, weeks * 0.65 + 7);
        if (animStyle === 'rise' || animStyle === 'chronological') {
          const reveal = (t * 1.35 - phase * 0.85) * 3.0;
          animH = baseH * Math.max(0.08, Math.min(1, reveal));
        } else if (animStyle === 'pulse') {
          const pulse = 0.5 + 0.5 * Math.sin((t - phase) * Math.PI * 4);
          animH = baseH * (0.86 + pulse * 0.24);
        } else {
          const wave = 0.5 + 0.5 * Math.sin((t - phase) * Math.PI * 2);
          animH = baseH * (0.76 + wave * 0.34);
        }
      }

      const faces = levelFaceIdx[tile.level] ?? levelFaceIdx['NONE']!;
      const w = tile.weekIndex;
      const d = tile.weekday;
      const a = project(w, d);
      const b = project(w + 1, d);
      const c = project(w + 1, d + 1);
      const e = project(w, d + 1);

      const top: Array<[number, number]> = [
        [a[0], a[1] - animH],
        [b[0], b[1] - animH],
        [c[0], c[1] - animH],
        [e[0], e[1] - animH],
      ];
      const left: Array<[number, number]> = [
        [e[0], e[1] - animH],
        [c[0], c[1] - animH],
        c,
        e,
      ];
      const right: Array<[number, number]> = [
        [b[0], b[1] - animH],
        [c[0], c[1] - animH],
        c,
        b,
      ];

      fillQuadIndexed(currFrame, width, height, left, faces.left);
      fillQuadIndexed(currFrame, width, height, right, faces.right);
      fillQuadIndexed(currFrame, width, height, top, faces.top);
    }
  });
}
