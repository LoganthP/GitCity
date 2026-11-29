import type { CalendarParkTile } from '@gitcity/shared-types';
import { getThemeById, hasTheme } from '@gitcity/theme-sdk';
import {
  getLevelColor,
  mixContributionColor,
  validContributionColor,
  type ContributionParkExportSpec,
  type ParkAnimationStyle,
  type ParkBackgroundStyle,
} from './contribution-park.js';

/**
 * GitHub-style isometric "3D contribution skyline" card for profile READMEs.
 *
 * - Pure SVG + CSS keyframes (no scripts), so it animates inside GitHub's <img>/camo proxy.
 * - Wrapped in an <a> pointing at the user's interactive GitCity page. Inside a README the
 *   image itself must also be wrapped in a Markdown link because GitHub renders SVGs as images.
 * - `theme: 'auto'` follows the viewer's light/dark preference via prefers-color-scheme.
 */

export type SkylineThemeId = 'auto' | 'github' | 'github-dark' | (string & {});
export type SkylineAnimation = ParkAnimationStyle | 'none';

export interface ContributionSkylineOptions {
  width?: number;
  height?: number;
  theme?: SkylineThemeId;
  animation?: SkylineAnimation;
  /** Seconds for one full animation cycle (wave) or the rise-in (rise). */
  durationSec?: number;
  /** Absolute URL the card links to (e.g. https://gitcity.example/city/octocat). */
  linkUrl?: string | null;
  showStats?: boolean;
  showLabels?: boolean;
  showBranding?: boolean;
  background?: ParkBackgroundStyle;
  accentColor?: string;
  /** Heading text; defaults to "N contributions in the last year". */
  title?: string;
}

interface Palette {
  bg: string;
  text: string;
  muted: string;
  accent: string;
  cardBg: string;
  cardBorder: string;
  levels: [string, string, string, string, string];
}

const GITHUB_LIGHT: Palette = {
  bg: '#ffffff',
  text: '#1f2328',
  muted: '#656d76',
  accent: '#2da44e',
  cardBg: '#ffffff',
  cardBorder: '#d0d7de',
  levels: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
};

const GITHUB_DARK: Palette = {
  bg: '#0d1117',
  text: '#e6edf3',
  muted: '#8d96a0',
  accent: '#3fb950',
  cardBg: '#0d1117',
  cardBorder: '#30363d',
  levels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
};

const LEVEL_INDEX: Record<CalendarParkTile['level'], number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;',
  );
}

function shade(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const c = (i: number) =>
    Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(i, i + 2), 16) * factor)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(0)}${c(2)}${c(4)}`;
}

function themePalette(themeId: string): Palette {
  if (themeId === 'github-dark') return GITHUB_DARK;
  if (themeId === 'github' || themeId === 'auto' || !hasTheme(themeId)) return GITHUB_LIGHT;
  const theme = getThemeById(themeId);
  const p = theme.palette;
  return {
    bg: p.sky,
    text: p.textOnCanvas,
    muted: `${p.textOnCanvas}b3`,
    accent: p.accent,
    cardBg: p.sky,
    cardBorder: p.groundSecondary,
    levels: [
      getLevelColor(theme, 'NONE'),
      getLevelColor(theme, 'FIRST_QUARTILE'),
      getLevelColor(theme, 'SECOND_QUARTILE'),
      getLevelColor(theme, 'THIRD_QUARTILE'),
      getLevelColor(theme, 'FOURTH_QUARTILE'),
    ],
  };
}

function customizePalette(palette: Palette, options: ContributionSkylineOptions): Palette {
  const background = options.background;
  const surface = background === 'dark' ? GITHUB_DARK : background === 'light' ? GITHUB_LIGHT : palette;
  const accent = options.accentColor;
  return {
    ...surface,
    bg: background === 'transparent' ? 'none' : surface.bg,
    accent: validContributionColor(accent) ? accent : palette.accent,
    levels: validContributionColor(accent)
      ? [palette.levels[0], ...([1, 2, 3, 4] as const).map((level) =>
          mixContributionColor(palette.levels[0], accent, level))] as Palette['levels']
      : palette.levels,
  };
}

function paletteCss(p: Palette): string {
  const rules: string[] = [
    `.bg{fill:${p.bg}}`,
    `.tx{fill:${p.text}}`,
    `.mu{fill:${p.muted}}`,
    `.ac{fill:${p.accent}}`,
    `.cd{fill:${p.cardBg};stroke:${p.cardBorder}}`,
  ];
  p.levels.forEach((c, i) => {
    rules.push(`.t${i}{fill:${c}}`, `.l${i}{fill:${shade(c, 0.86)}}`, `.r${i}{fill:${shade(c, 0.72)}}`);
  });
  return rules.join('');
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}`;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export interface SkylineStats {
  total: number;
  firstDate: string | null;
  lastDate: string | null;
  bestCount: number;
  bestDate: string | null;
  average: number;
  longest: { days: number; start: string | null; end: string | null };
  current: { days: number; start: string | null; end: string | null };
}

/** Computes the GitHub-style summary stats from calendar tiles (sorted by date internally). */
export function computeSkylineStats(tiles: CalendarParkTile[]): SkylineStats {
  const days = [...tiles].sort((a, b) => a.date.localeCompare(b.date));
  let total = 0;
  let best: CalendarParkTile | null = null;
  let longest = { days: 0, start: null as string | null, end: null as string | null };
  let run = { days: 0, start: null as string | null };

  for (const d of days) {
    total += d.count;
    if (!best || d.count > best.count) best = d;
    if (d.count > 0) {
      if (run.days === 0) run.start = d.date;
      run.days += 1;
      if (run.days > longest.days) longest = { days: run.days, start: run.start, end: d.date };
    } else {
      run = { days: 0, start: null };
    }
  }

  // Current streak ends today, or yesterday when today has no contributions yet.
  let current = { days: 0, start: null as string | null, end: null as string | null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx]!.count === 0) idx -= 1;
  if (idx >= 0 && days[idx]!.count > 0) {
    const end = days[idx]!.date;
    let start = end;
    let count = 0;
    while (idx >= 0 && days[idx]!.count > 0) {
      start = days[idx]!.date;
      count += 1;
      idx -= 1;
    }
    current = { days: count, start, end };
  }

  return {
    total,
    firstDate: days[0]?.date ?? null,
    lastDate: days[days.length - 1]?.date ?? null,
    bestCount: best?.count ?? 0,
    bestDate: best && best.count > 0 ? best.date : null,
    average: days.length > 0 ? total / days.length : 0,
    longest,
    current,
  };
}

function statCard(
  x: number,
  y: number,
  title: string,
  cols: Array<{ value: string; unit?: string; label: string; sub: string }>,
  scale: number,
): string {
  const colW = 150 * scale;
  const w = cols.length * colW + 28 * scale;
  const h = 112 * scale;
  const parts = [
    `<text class="tx" x="${x}" y="${y}" font-size="${17 * scale}" font-weight="600">${escapeXml(title)}</text>`,
    `<rect class="cd" x="${x}" y="${y + 12 * scale}" width="${w}" height="${h}" rx="${8 * scale}" stroke-width="1"/>`,
  ];
  cols.forEach((c, i) => {
    const cx = x + 18 * scale + i * colW;
    const unit = c.unit
      ? `<tspan font-size="${19 * scale}" dx="${4 * scale}">${escapeXml(c.unit)}</tspan>`
      : '';
    parts.push(
      `<text class="ac" x="${cx}" y="${y + 58 * scale}" font-size="${34 * scale}" font-weight="600">${escapeXml(c.value)}${unit}</text>`,
      `<text class="tx" x="${cx}" y="${y + 84 * scale}" font-size="${14 * scale}" font-weight="600">${escapeXml(c.label)}</text>`,
      `<text class="mu" x="${cx}" y="${y + 106 * scale}" font-size="${13 * scale}">${escapeXml(c.sub)}</text>`,
    );
  });
  return parts.join('');
}

export function renderContributionSkylineToSvg(
  spec: ContributionParkExportSpec,
  options: ContributionSkylineOptions = {},
): string {
  const width = Math.min(1600, Math.max(480, Math.round(options.width ?? 900)));
  const height = Math.min(1000, Math.max(260, Math.round(options.height ?? Math.round(width * 0.62))));
  const themeId = options.theme ?? 'auto';
  const animation: SkylineAnimation = options.animation ?? 'wave';
  const duration = Math.min(20, Math.max(3, options.durationSec ?? 9));
  const showStats = options.showStats !== false;
  const linkUrl = options.linkUrl && /^https?:\/\//i.test(options.linkUrl) ? options.linkUrl : null;
  const s = Math.min(width / 900, height / 440); // typography scale

  const tiles = spec.tiles;
  const stats = computeSkylineStats(tiles);
  const weeks = Math.max(1, spec.maxWeekIndex + 1);

  // Isometric axes: weeks run down-right, weekdays run down-left (GitHub's 3D layout).
  const span = width * 0.92;
  const unit = Math.min(span / (weeks * 0.9 + 7 * 0.5), height / (weeks * 0.7 + 5));
  const W = { x: unit * 0.9, y: unit * 0.38 };
  const D = { x: -unit * 0.5, y: unit * 0.42 };
  const maxCount = Math.max(1, ...tiles.map((t) => t.count));
  const topMargin = 58 * s;
  const bottomMargin = 40 * s;
  const gridDepthPx = weeks * W.y + 7 * D.y;
  const maxBarPx = Math.max(unit * 1.5, Math.min(unit * 7, height - topMargin - bottomMargin - gridDepthPx));
  // Linear like GitHub's 3D view, with a minimum so 1-contribution days stay visible.
  const barH = (count: number) =>
    count <= 0 ? unit * 0.14 : unit * 0.3 + (maxBarPx - unit * 0.3) * (count / maxCount);

  const originX = (width - (weeks * W.x - 7 * D.x)) / 2 + 7 * -D.x;
  const originY = topMargin + maxBarPx;
  const P = (w: number, d: number) => ({ x: originX + w * W.x + d * D.x, y: originY + w * W.y + d * D.y });
  const pt = (p: { x: number; y: number }, dy = 0) => `${p.x.toFixed(1)},${(p.y - dy).toFixed(1)}`;

  // Painter's order: back (small week+day) to front.
  const ordered = [...tiles].sort(
    (a, b) => a.weekIndex + a.weekday - (b.weekIndex + b.weekday) || a.weekIndex - b.weekIndex,
  );

  const bars: string[] = [];
  for (const t of ordered) {
    const w = t.weekIndex;
    const d = t.weekday;
    const lv = LEVEL_INDEX[t.level] ?? 0;
    const h = barH(t.count);
    const a = P(w, d);
    const b = P(w + 1, d);
    const c = P(w + 1, d + 1);
    const e = P(w, d + 1);
    const top = `${pt(a, h)} ${pt(b, h)} ${pt(c, h)} ${pt(e, h)}`;
    const left = `${pt(e, h)} ${pt(c, h)} ${pt(c)} ${pt(e)}`;
    const right = `${pt(b, h)} ${pt(c, h)} ${pt(c)} ${pt(b)}`;
    const ox = ((a.x + c.x) / 2).toFixed(1);
    const oy = c.y.toFixed(1);
    const stagger = animation === 'chronological' ? 0.65 : 0.28;
    const delay = ((w / weeks) * duration * stagger + (d / 7) * 0.12).toFixed(2);
    const title = `<title>${escapeXml(t.date)}: ${t.count} contribution${t.count === 1 ? '' : 's'}</title>`;
    const anim = animation !== 'none' && t.count > 0;
    bars.push(
      `<g${anim ? ` class="bar" style="transform-origin:${ox}px ${oy}px;animation-delay:${delay}s"` : ''}>${title}<polygon class="l${lv}" points="${left}"/><polygon class="r${lv}" points="${right}"/><polygon class="t${lv}" points="${top}"/></g>`,
    );
  }


  const theme = themePalette(themeId);
  const paletteForMode = (background: 'light' | 'dark') =>
    customizePalette(hasTheme(themeId) ? theme : background === 'dark' ? GITHUB_DARK : GITHUB_LIGHT,
      { ...options, background });
  let css = options.background === 'system'
    ? paletteCss(paletteForMode('light')) + `@media (prefers-color-scheme: dark){${paletteCss(paletteForMode('dark'))}}`
    : options.background === 'light' || options.background === 'dark'
      ? paletteCss(paletteForMode(options.background))
      : paletteCss(customizePalette(theme, options));
  if (themeId === 'auto' && options.background !== 'system' &&
      options.background !== 'light' && options.background !== 'dark') {
    css += `@media (prefers-color-scheme: dark){${paletteCss(customizePalette(GITHUB_DARK, options))}}`;
  }
  css += 'text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif}';
  if (animation === 'wave') {
    css +=
      `.bar{transform-box:view-box;animation:gcw ${duration}s cubic-bezier(.33,1,.68,1) infinite both}` +
      '@keyframes gcw{0%{transform:scaleY(.04)}22%{transform:scaleY(1.06)}28%{transform:scaleY(1)}78%{transform:scaleY(1)}96%,100%{transform:scaleY(.04)}}';
  } else if (animation === 'rise') {
    css +=
      `.bar{transform-box:view-box;animation:gcr ${duration}s cubic-bezier(.33,1,.68,1) both}` +
      '@keyframes gcr{0%{transform:scaleY(.04)}80%{transform:scaleY(1.05)}100%{transform:scaleY(1)}}';
  } else if (animation === 'pulse') {
    css += `.bar{transform-box:view-box;animation:gcb ${duration}s ease-in-out infinite both}` +
      '@keyframes gcb{0%,100%{transform:scaleY(1);opacity:1}50%{transform:scaleY(.85);opacity:.7}}';
  } else if (animation === 'chronological') {
    css += `.bar{transform-box:view-box;animation:gcc ${duration}s ease-in-out infinite both}` +
      '@keyframes gcc{0%,100%{transform:scaleY(.04)}26%,85%{transform:scaleY(1)}}';
  }
  css += '@media (prefers-reduced-motion: reduce){.bar{animation:none!important}}';
  css += '.pulse{animation:gcp 2.4s ease-in-out infinite}@keyframes gcp{0%,100%{opacity:1}50%{opacity:.35}}';

  const heading = options.title ?? `${fmtInt(stats.total)} contributions ${spec.year ? `in ${spec.year}` : 'in the last year'}`;
  const statsSvg = showStats
    ? [
        statCard(
          width - 360 * s - 24 * s,
          36 * s,
          'Contributions',
          [
            {
              value: fmtInt(stats.total),
              label: 'Total',
              sub: `${fmtDate(stats.firstDate)} → ${fmtDate(stats.lastDate)}`,
            },
            { value: fmtInt(stats.bestCount), label: 'Best day', sub: fmtDate(stats.bestDate) },
          ],
          s,
        ),
        `<text class="mu" x="${(width - 24 * s).toFixed(1)}" y="${(186 * s).toFixed(1)}" font-size="${14 * s}" text-anchor="end">Average: <tspan class="ac">${stats.average.toFixed(2)}</tspan> / day</text>`,
        statCard(
          24 * s,
          height - 150 * s,
          'Streaks',
          [
            {
              value: String(stats.longest.days),
              unit: 'days',
              label: 'Longest',
              sub: stats.longest.days ? `${fmtDate(stats.longest.start)} → ${fmtDate(stats.longest.end)}` : '—',
            },
            {
              value: String(stats.current.days),
              unit: 'days',
              label: 'Current',
              sub: stats.current.days ? `${fmtDate(stats.current.start)} → ${fmtDate(stats.current.end)}` : '—',
            },
          ],
          s,
        ),
      ].join('')
    : '';

  const legendX = width - 24 * s;
  const legendY = height - 20 * s;
  const legend = [
    `<text class="mu" x="${(legendX - 6 * 15 * s - 40 * s).toFixed(1)}" y="${legendY.toFixed(1)}" font-size="${12 * s}" text-anchor="end">Less</text>`,
    ...[0, 1, 2, 3, 4].map(
      (i) =>
        `<rect class="t${i}" x="${(legendX - (5 - i) * 15 * s - 36 * s).toFixed(1)}" y="${(legendY - 10 * s).toFixed(1)}" width="${11 * s}" height="${11 * s}" rx="${2 * s}"/>`,
    ),
    `<text class="mu" x="${legendX.toFixed(1)}" y="${legendY.toFixed(1)}" font-size="${12 * s}" text-anchor="end">More</text>`,
  ].join('');

  const labels = options.showLabels ? spec.monthMarkers.map(({ label, weekIndex }) => {
    const point = P(weekIndex, 7);
    return `<text class="mu" x="${point.x.toFixed(1)}" y="${(point.y + 14 * s).toFixed(1)}" font-size="${11 * s}" text-anchor="middle">${escapeXml(label)}</text>`;
  }).join('') : '';

  const cta = linkUrl
    ? `<g><circle class="ac pulse" cx="${(24 * s + 4 * s).toFixed(1)}" cy="${(height - 16 * s).toFixed(1)}" r="${4 * s}"/><text class="ac" x="${(24 * s + 14 * s).toFixed(1)}" y="${(height - 12 * s).toFixed(1)}" font-size="${12.5 * s}" font-weight="600">Explore @${escapeXml(spec.username)}'s 3D GitCity →</text></g>`
    : `<text class="mu" x="${24 * s}" y="${(height - 12 * s).toFixed(1)}" font-size="${12 * s}">GitCity · @${escapeXml(spec.username)}</text>`;

  const unavailable = !spec.available || tiles.length === 0;
  const body = unavailable
    ? `<text class="mu" x="${width / 2}" y="${height / 2}" font-size="${16 * s}" text-anchor="middle">Contribution calendar unavailable (server needs a GITHUB_TOKEN)</text>`
    : `<g>${bars.join('')}</g>${labels}${statsSvg}`;

  const inner = [
    `<rect class="bg" width="${width}" height="${height}" rx="${10 * s}"/>`,
    `<text class="tx" x="${24 * s}" y="${30 * s}" font-size="${20 * s}" font-weight="400">${escapeXml(heading)}</text>`,
    body,
    legend,
    options.showBranding !== false ? cta : '',
  ].join('');

  const desc = `${spec.username}: ${fmtInt(stats.total)} contributions, longest streak ${stats.longest.days} days, current streak ${stats.current.days} days.`;
  const wrapped = linkUrl
    ? `<a href="${escapeXml(linkUrl)}" xlink:href="${escapeXml(linkUrl)}" target="_blank">${inner}</a>`
    : inner;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="gc-title gc-desc"><title id="gc-title">GitCity contribution skyline for @${escapeXml(spec.username)}</title><desc id="gc-desc">${escapeXml(desc)}</desc><style>${css}</style>${wrapped}</svg>`;
}
