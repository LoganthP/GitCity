import type { CalendarParkTile, CityModel, ContributionDay, NormalizedGitHubDataset } from '@gitcity/shared-types';
import { getThemeById, type ThemeManifest } from '@gitcity/theme-sdk';

export type ParkAnimationStyle = 'wave' | 'rise' | 'pulse' | 'chronological';

export type ParkBackgroundStyle = 'theme' | 'dark' | 'light' | 'transparent' | 'system';

export interface ContributionParkExportSpec {
  username: string;
  isDemo: boolean;
  year: number | null;
  available: boolean;
  totalContributions: number | null;
  activeDays: number;
  longestStreak: number;
  currentStreak: number;
  tiles: CalendarParkTile[];
  monthMarkers: Array<{ label: string; weekIndex: number }>;
  maxWeekIndex: number;
}

export interface ContributionParkRenderOptions {
  width?: number;
  height?: number;
  themeId?: string;
  animated?: boolean;
  animationStyle?: ParkAnimationStyle;
  animationDurationSec?: number;
  background?: ParkBackgroundStyle;
  showLabels?: boolean;
  showStats?: boolean;
  showBranding?: boolean;
  accentColor?: string;
}

const XML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => XML_ESCAPE_MAP[ch] ?? ch);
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

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${c(r).toString(16).padStart(2, '0')}${c(g).toString(16).padStart(2, '0')}${c(b)
    .toString(16)
    .padStart(2, '0')}`;
}

function lerpColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

function adjustBrightness(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r * factor, g * factor, b * factor);
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeMonthMarkers(tiles: CalendarParkTile[]): Array<{ label: string; weekIndex: number }> {
  const markers: Array<{ label: string; weekIndex: number }> = [];
  let lastYm = '';
  let lastWeek = -4;
  const sorted = [...tiles].sort((a, b) => a.weekIndex - b.weekIndex || a.weekday - b.weekday);
  for (const tile of sorted) {
    const ym = tile.date.slice(0, 7);
    const monthNum = Number(tile.date.slice(5, 7));
    if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) continue;
    if (ym !== lastYm && tile.weekIndex - lastWeek >= 2) {
      lastYm = ym;
      lastWeek = tile.weekIndex;
      markers.push({
        label: MONTH_NAMES[monthNum - 1]!,
        weekIndex: tile.weekIndex,
      });
    }
  }
  return markers;
}

export function extractParkSpecFromCity(city: CityModel): ContributionParkExportSpec {
  const maxWeekIndex = city.calendarPark.tiles.reduce((m, t) => Math.max(m, t.weekIndex), 52);
  return {
    username: city.username,
    isDemo: city.isDemo,
    year: city.isDemo ? Number(city.calendarPark.tiles[0]?.date.slice(0, 4)) || null : null,
    available: city.calendarPark.available,
    totalContributions: city.stats.totalContributions,
    activeDays: city.stats.activeDays,
    longestStreak: city.stats.longestStreak,
    currentStreak: city.stats.currentStreak,
    tiles: city.calendarPark.tiles,
    monthMarkers: computeMonthMarkers(city.calendarPark.tiles),
    maxWeekIndex,
  };
}

export function extractParkSpecFromDataset(dataset: NormalizedGitHubDataset): ContributionParkExportSpec {
  const tiles: CalendarParkTile[] = dataset.calendar.days.map((day: ContributionDay) => {
    const height =
      day.contributionCount === 0
        ? 0.14
        : Math.round((0.28 + Math.min(3.4, Math.log1p(day.contributionCount) * 0.85)) * 100) / 100;
    return {
      date: day.date,
      count: day.contributionCount,
      level: day.level,
      weekIndex: day.weekIndex,
      weekday: day.weekday,
      position: { x: day.weekIndex * 1.05, z: day.weekday * 1.05 },
      height,
      hasMonument: day.level === 'FOURTH_QUARTILE' && day.contributionCount >= 10,
      hasGarden: day.contributionCount > 0 && day.weekday % 2 === 0,
    };
  });

  const maxWeekIndex = tiles.reduce((m, t) => Math.max(m, t.weekIndex), 52);
  return {
    username: dataset.username,
    isDemo: dataset.isDemo,
    year: dataset.calendar.year,
    available: dataset.calendar.available,
    totalContributions: dataset.calendar.totalContributions,
    activeDays: dataset.calendar.activeDays,
    longestStreak: dataset.calendar.longestStreak,
    currentStreak: dataset.calendar.currentStreak,
    tiles,
    monthMarkers: computeMonthMarkers(tiles),
    maxWeekIndex,
  };
}

export function validContributionColor(color: string | undefined): color is string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
}

export function mixContributionColor(base: string, accent: string, level: number): string {
  return lerpColor(base, accent, level / 4);
}

export function getLevelColor(theme: ThemeManifest, level: CalendarParkTile['level']): string {
  const base = theme.palette.parkBase;
  const accent = theme.palette.accent;
  const lit = theme.palette.windowLit;
  switch (level) {
    case 'NONE':
      return lerpColor(base, theme.palette.groundSecondary, 0.35);
    case 'FIRST_QUARTILE':
      return lerpColor(base, accent, 0.35);
    case 'SECOND_QUARTILE':
      return lerpColor(base, accent, 0.62);
    case 'THIRD_QUARTILE':
      return lerpColor(base, accent, 0.86);
    case 'FOURTH_QUARTILE':
      return lerpColor(accent, lit, 0.25);
  }
}

export function resolveParkBackgroundColors(
  theme: ThemeManifest,
  bg: ParkBackgroundStyle,
): { skyTop: string; skyBottom: string; textColor: string; cardBg: string; transparent: boolean } {
  if (bg === 'transparent') {
    return {
      skyTop: theme.palette.sky,
      skyBottom: theme.palette.skyHorizon,
      textColor: theme.palette.textOnCanvas,
      cardBg: theme.palette.building,
      transparent: true,
    };
  }
  if (bg === 'dark') {
    return {
      skyTop: '#0D1117',
      skyBottom: '#161B22',
      textColor: '#F0F6FC',
      cardBg: '#1C2331',
      transparent: false,
    };
  }
  if (bg === 'light' || bg === 'system') {
    return {
      skyTop: '#F7FAF9',
      skyBottom: '#EDF3F1',
      textColor: '#172C2A',
      cardBg: '#FFFFFF',
      transparent: false,
    };
  }
  return {
    skyTop: theme.palette.sky,
    skyBottom: theme.palette.skyHorizon,
    textColor: theme.palette.textOnCanvas,
    cardBg: theme.palette.building,
    transparent: false,
  };
}

/**
 * Renders the GitCity Contribution Calendar Park as a self-contained isometric SVG.
 * Supports both animated SVG (GitHub-safe declarative CSS animations, zero scripts) and static SVG fallback.
 */
export function renderContributionParkToSvg(
  spec: ContributionParkExportSpec,
  options: ContributionParkRenderOptions = {},
): string {
  const width = Math.min(2000, Math.max(480, Math.round(options.width ?? 960)));
  const height = Math.min(800, Math.max(160, Math.round(options.height ?? 240)));
  const originalTheme = getThemeById(options.themeId ?? 'emerald');
  const theme = validContributionColor(options.accentColor)
    ? { ...originalTheme, palette: { ...originalTheme.palette, accent: options.accentColor } }
    : originalTheme;
  const animated = options.animated ?? true;
  const animStyle: ParkAnimationStyle = options.animationStyle ?? 'wave';
  const durationSec = Math.min(10, Math.max(3, options.animationDurationSec ?? 6));
  const bgStyle: ParkBackgroundStyle = options.background ?? 'theme';
  const showLabels = options.showLabels ?? true;
  const showStats = options.showStats ?? true;
  const showBranding = options.showBranding ?? true;

  const isSystem = bgStyle === 'system';
  const paletteBg = isSystem
    ? {
        skyTop: 'var(--gc-sky-top)',
        skyBottom: 'var(--gc-sky-bottom)',
        textColor: 'var(--gc-text)',
        cardBg: 'var(--gc-card)',
        transparent: false,
      }
    : resolveParkBackgroundColors(theme, bgStyle);
  const customProperties = (mode: 'light' | 'dark') => {
    const { skyTop, skyBottom, textColor, cardBg } = resolveParkBackgroundColors(theme, mode);
    return `svg{--gc-sky-top:${skyTop};--gc-sky-bottom:${skyBottom};--gc-text:${textColor};--gc-card:${cardBg}}`;
  };
  const systemStyle = isSystem
    ? `<style>${customProperties('light')}@media (prefers-color-scheme: dark){${customProperties('dark')}}</style>`
    : '';

  // Isometric basis mapping 53 weeks x 7 days cleanly across horizontal panorama
  const weeksCount = Math.max(52, spec.maxWeekIndex + 1);
  const cos = 0.88;
  const sin = 0.42;

  // Center of grid in grid coordinates
  const midW = (weeksCount - 1) / 2;
  const midD = 3;
  // Total isometric width ~ (weeksCount + 7) * cos * step, depth ~ (weeksCount + 7) * sin * step
  const stepX = (width * 0.78) / ((weeksCount + 9) * cos);
  const stepY = (height * 0.64) / ((weeksCount + 9) * sin);
  const scale = Math.min(stepX, stepY);

  const originX = width * 0.52;
  const originY = showStats ? height * 0.62 : height * 0.56;

  const project = (wx: number, wy: number, wz: number) => {
    const gx = wx - midW;
    const gz = wz - midD;
    return {
      px: originX + (gx - gz) * cos * scale,
      py: originY + (gx + gz) * sin * scale - wy * scale * 2.4,
    };
  };

  // Sculpted terrace base polygon
  const pad = 1.4;
  const b00 = project(-pad, 0, -pad);
  const b10 = project(weeksCount - 1 + pad, 0, -pad);
  const b11 = project(weeksCount - 1 + pad, 0, 6 + pad);
  const b01 = project(-pad, 0, 6 + pad);

  const baseDepth = 0.65;
  const d10 = project(weeksCount - 1 + pad, -baseDepth, -pad);
  const d11 = project(weeksCount - 1 + pad, -baseDepth, 6 + pad);
  const d01 = project(-pad, -baseDepth, 6 + pad);

  const topTerPts = `${b00.px.toFixed(1)},${b00.py.toFixed(1)} ${b10.px.toFixed(1)},${b10.py.toFixed(1)} ${b11.px.toFixed(1)},${b11.py.toFixed(1)} ${b01.px.toFixed(1)},${b01.py.toFixed(1)}`;
  const leftTerPts = `${b01.px.toFixed(1)},${b01.py.toFixed(1)} ${b11.px.toFixed(1)},${b11.py.toFixed(1)} ${d11.px.toFixed(1)},${d11.py.toFixed(1)} ${d01.px.toFixed(1)},${d01.py.toFixed(1)}`;
  const rightTerPts = `${b11.px.toFixed(1)},${b11.py.toFixed(1)} ${b10.px.toFixed(1)},${b10.py.toFixed(1)} ${d10.px.toFixed(1)},${d10.py.toFixed(1)} ${d11.px.toFixed(1)},${d11.py.toFixed(1)}`;

  // Sort tiles back-to-front
  const sortedTiles = [...spec.tiles].sort(
    (a, b) => a.weekIndex + a.weekday - (b.weekIndex + b.weekday),
  );

  const half = 0.39;
  const tilesSvg = sortedTiles
    .map((tile) => {
      const col = getLevelColor(theme, tile.level);
      const topFill = adjustBrightness(col, 1.12);
      const leftFill = adjustBrightness(col, 0.9);
      const rightFill = adjustBrightness(col, 0.72);
      const stroke = adjustBrightness(col, 0.56);

      const h = tile.count === 0 ? 0.16 : Math.min(3.6, 0.32 + Math.log1p(tile.count) * 0.9);
      const wx = tile.weekIndex;
      const wz = tile.weekday;

      const p = (dx: number, dy: number, dz: number) => project(wx + dx, dy, wz + dz);
      const t00 = p(-half, h, -half);
      const t10 = p(half, h, -half);
      const t11 = p(half, h, half);
      const t01 = p(-half, h, half);
      const f01 = p(-half, 0, half);
      const f11 = p(half, 0, half);
      const f10 = p(half, 0, -half);

      const leftFace = `${f01.px.toFixed(1)},${f01.py.toFixed(1)} ${f11.px.toFixed(1)},${f11.py.toFixed(1)} ${t11.px.toFixed(1)},${t11.py.toFixed(1)} ${t01.px.toFixed(1)},${t01.py.toFixed(1)}`;
      const rightFace = `${f11.px.toFixed(1)},${f11.py.toFixed(1)} ${f10.px.toFixed(1)},${f10.py.toFixed(1)} ${t10.px.toFixed(1)},${t10.py.toFixed(1)} ${t11.px.toFixed(1)},${t11.py.toFixed(1)}`;
      const topFace = `${t00.px.toFixed(1)},${t00.py.toFixed(1)} ${t10.px.toFixed(1)},${t10.py.toFixed(1)} ${t11.px.toFixed(1)},${t11.py.toFixed(1)} ${t01.px.toFixed(1)},${t01.py.toFixed(1)}`;

      const delayRatio =
        animStyle === 'rise' || animStyle === 'chronological'
          ? tile.weekIndex / Math.max(1, weeksCount)
          : (tile.weekIndex * 0.65 + tile.weekday) / Math.max(1, weeksCount * 0.65 + 7);
      const delaySec = (delayRatio * durationSec * 0.72).toFixed(2);
      const isPeak = tile.level === 'FOURTH_QUARTILE' || tile.hasMonument;

      const animClass = animated
        ? tile.count > 0
          ? isPeak
            ? 'gc-tile gc-peak'
            : 'gc-tile'
          : 'gc-idle'
        : '';

      const beacon =
        tile.hasMonument && tile.count > 0
          ? (() => {
              const tip = p(0, h + 0.55, 0);
              return `<circle cx="${tip.px.toFixed(1)}" cy="${tip.py.toFixed(1)}" r="${Math.max(
                1.6,
                scale * 0.22,
              ).toFixed(1)}" fill="#E7B86A" />`;
            })()
          : '';

      return `<g class="${animClass}" style="${
        animated && tile.count > 0 ? `animation-delay:-${delaySec}s;` : ''
      }"><title>${escapeXml(tile.date)}: ${tile.count} contributions</title><polygon points="${leftFace}" fill="${escapeXml(
        leftFill,
      )}" stroke="${escapeXml(stroke)}" stroke-width="0.45" /><polygon points="${rightFace}" fill="${escapeXml(
        rightFill,
      )}" stroke="${escapeXml(stroke)}" stroke-width="0.45" /><polygon points="${topFace}" fill="${escapeXml(
        topFill,
      )}" stroke="${escapeXml(stroke)}" stroke-width="0.45" />${beacon}</g>`;
    })
    .join('');

  // Month labels along upper rim
  const labelsSvg = showLabels
    ? spec.monthMarkers
        .map((m) => {
          const pt = project(m.weekIndex, 0.2, -1.6);
          return `<text x="${pt.px.toFixed(1)}" y="${pt.py.toFixed(1)}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="${Math.max(
            9,
            Math.round(height * 0.042),
          )}" font-weight="600" fill="${escapeXml(
            paletteBg.textColor,
          )}" fill-opacity="0.72" text-anchor="middle">${escapeXml(m.label)}</text>`;
        })
        .join('')
    : '';

  const weekdayLabelsSvg = showLabels
    ? [
        { idx: 1, text: 'Mon' },
        { idx: 3, text: 'Wed' },
        { idx: 5, text: 'Fri' },
      ]
        .map((w) => {
          const pt = project(-2.1, 0.1, w.idx);
          return `<text x="${pt.px.toFixed(1)}" y="${pt.py.toFixed(1)}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="${Math.max(
            8,
            Math.round(height * 0.036),
          )}" fill="${escapeXml(paletteBg.textColor)}" fill-opacity="0.65" text-anchor="end">${w.text}</text>`;
        })
        .join('')
    : '';

  const safeTitle = escapeXml(
    spec.isDemo ? `${spec.username} (Demo Park)` : `@${spec.username} · Contribution Park`,
  );
  const contribText =
    spec.available && spec.totalContributions !== null
      ? `${spec.totalContributions.toLocaleString('en-US')} contributions · ${spec.activeDays} active days · ${spec.longestStreak}d streak`
      : 'Contribution calendar unavailable without GraphQL token';

  const statsSvg = showStats
    ? `<g transform="translate(18, 14)">
        <rect x="0" y="0" width="${Math.min(430, width - 36)}" height="46" rx="10" fill="${escapeXml(
          paletteBg.cardBg,
        )}" fill-opacity="0.86" stroke="${escapeXml(theme.palette.accent)}" stroke-opacity="0.35" />
        <text x="14" y="20" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="13" font-weight="700" fill="${escapeXml(
          paletteBg.textColor,
        )}">${safeTitle}${spec.year ? ` (${spec.year})` : ''}</text>
        <text x="14" y="36" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" fill="${escapeXml(
          theme.palette.accent,
        )}">${escapeXml(contribText)}</text>
      </g>`
    : '';

  const brandingSvg = showBranding
    ? `<g transform="translate(${width - 178}, ${height - 26})">
        <rect x="0" y="0" width="164" height="18" rx="6" fill="${escapeXml(
          paletteBg.cardBg,
        )}" fill-opacity="0.78" />
        <text x="8" y="12.5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" fill="${escapeXml(
          paletteBg.textColor,
        )}">GitCity · ${escapeXml(theme.name)}</text>
      </g>`
    : '';

  const unavailableNotice = !spec.available
    ? `<text x="${width / 2}" y="${height / 2 + 8}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="${escapeXml(
        paletteBg.textColor,
      )}" fill-opacity="0.75">Contribution calendar data requires GITHUB_TOKEN on server</text>`
    : '';

  const keyframeBlock =
    animStyle === 'rise' || animStyle === 'chronological'
      ? `@keyframes gcTileAnim {
          0%, 8% { transform: translateY(8px); opacity: 0.35; }
          25%, 78% { transform: translateY(0px); opacity: 1; }
          92%, 100% { transform: translateY(4px); opacity: 0.6; }
        }`
      : animStyle === 'pulse'
        ? `@keyframes gcTileAnim {
            0%, 100% { opacity: 0.84; }
            50% { opacity: 1; filter: brightness(1.16); }
          }`
        : `@keyframes gcTileAnim {
            0%, 100% { transform: translateY(0px); }
            50% { transform: translateY(-4.5px); }
          }`;

  const styleElement = animated
    ? `<style>
      .gc-tile { animation: gcTileAnim ${durationSec}s ease-in-out infinite; will-change: transform, opacity; }
      .gc-peak { animation: gcTileAnim ${durationSec}s ease-in-out infinite; filter: drop-shadow(0 0 2px ${escapeXml(
        theme.palette.windowLit,
      )}); }
      @media (prefers-reduced-motion: reduce) {
        .gc-tile, .gc-peak { animation: none !important; transform: none !important; opacity: 1 !important; }
      }
      ${keyframeBlock}
    </style>`
    : '';

  const bgRect = paletteBg.transparent
    ? ''
    : `<rect width="${width}" height="${height}" fill="url(#gc-park-sky)" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="gc-park-title gc-park-desc">
  <title id="gc-park-title">${safeTitle}</title>
  <desc id="gc-park-desc">${escapeXml(
    `Isometric GitCity Contribution Calendar Park for ${spec.username}: ${contribText}`,
  )}</desc>
  <defs>
    <linearGradient id="gc-park-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${escapeXml(paletteBg.skyTop)}" />
      <stop offset="100%" stop-color="${escapeXml(paletteBg.skyBottom)}" />
    </linearGradient>
  </defs>
  ${systemStyle}
  ${styleElement}
  ${bgRect}
  <polygon points="${leftTerPts}" fill="${escapeXml(adjustBrightness(theme.palette.parkBase, 0.78))}" />
  <polygon points="${rightTerPts}" fill="${escapeXml(adjustBrightness(theme.palette.parkBase, 0.65))}" />
  <polygon points="${topTerPts}" fill="${escapeXml(theme.palette.parkBase)}" stroke="${escapeXml(
    theme.palette.accent,
  )}" stroke-opacity="0.35" stroke-width="1" />
  ${labelsSvg}
  ${weekdayLabelsSvg}
  ${tilesSvg}
  ${unavailableNotice}
  ${statsSvg}
  ${brandingSvg}
</svg>`;
}
