export { contributionSvgVariants } from './contribution-bundle.js';
export {
  computeMonthMarkers,
  extractParkSpecFromCity,
  extractParkSpecFromDataset,
  getLevelColor,
  renderContributionParkToSvg,
  resolveParkBackgroundColors,
  type ContributionParkExportSpec,
  type ContributionParkRenderOptions,
  type ParkAnimationStyle,
  type ParkBackgroundStyle,
} from './contribution-park.js';
export {
  computeSkylineStats,
  renderContributionSkylineToSvg,
  type ContributionSkylineOptions,
  type SkylineAnimation,
  type SkylineStats,
  type SkylineThemeId,
} from './contribution-skyline.js';
export {
  renderContributionParkToGif,
  renderContributionSkylineToGif,
  type EncodedGifResult,
  type ParkGifExportOptions,
} from './gif-encoder.js';
export {
  GITCITY_README_START,
  GITCITY_README_END,
  validatePublicHttpsUrl,
  buildCityDestinationUrl,
  buildGitCityEmbed,
  upsertGitCityReadmeBlock,
  buildScheduledWorkflowYaml,
  type ProfileEmbedFormat,
  type GitCityEmbedInput,
  type GitCityEmbedOutput,
  type WorkflowGeneratorInput,
} from './readme-embed.js';

import type { CityBuilding, CityModel } from '@gitcity/shared-types';
import { getThemeById, type ThemeManifest } from '@gitcity/theme-sdk';

export interface SvgRenderOptions {
  width?: number;
  height?: number;
  themeId?: string;
  showStats?: boolean;
  cameraAngle?: 'isometric' | 'front' | 'topdown';
  backgroundOverride?: string;
}

const XML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => XML_ESCAPE_MAP[ch] ?? ch);
}

function adjustHexBrightness(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

function projectPoint(
  x: number,
  y: number,
  z: number,
  angle: 'isometric' | 'front' | 'topdown',
  scale: number,
  originX: number,
  originY: number,
): { px: number; py: number } {
  if (angle === 'topdown') {
    return {
      px: originX + x * scale,
      py: originY + z * scale,
    };
  }
  if (angle === 'front') {
    return {
      px: originX + x * scale,
      py: originY + z * scale * 0.32 - y * scale * 1.1,
    };
  }
  // True isometric projection
  const cos = 0.866;
  const sin = 0.5;
  return {
    px: originX + (x - z) * cos * scale,
    py: originY + (x + z) * sin * scale - y * scale * 1.15,
  };
}

function renderIsometricBuilding(
  b: CityBuilding,
  theme: ThemeManifest,
  angle: 'isometric' | 'front' | 'topdown',
  scale: number,
  originX: number,
  originY: number,
): string {
  const hw = b.footprint.width / 2;
  const hd = b.footprint.depth / 2;
  const h = b.height * 0.82;

  const baseColor = b.isArchived ? '#8E9997' : b.color || theme.palette.building;
  const topFill = adjustHexBrightness(baseColor, 1.08);
  const leftFill = adjustHexBrightness(baseColor, 0.86);
  const rightFill = adjustHexBrightness(baseColor, 0.72);
  const strokeColor = theme.id === 'blueprint' ? theme.palette.accent : adjustHexBrightness(baseColor, 0.52);

  if (angle === 'topdown') {
    const p = projectPoint(b.position.x, 0, b.position.z, angle, scale, originX, originY);
    const rw = b.footprint.width * scale;
    const rd = b.footprint.depth * scale;
    return `<rect x="${(p.px - rw / 2).toFixed(1)}" y="${(p.py - rd / 2).toFixed(1)}" width="${rw.toFixed(
      1,
    )}" height="${rd.toFixed(1)}" rx="2" fill="${escapeXml(topFill)}" stroke="${escapeXml(
      strokeColor,
    )}" stroke-width="1" />`;
  }

  // 8 vertices of cuboid
  const p = (dx: number, dy: number, dz: number) =>
    projectPoint(b.position.x + dx, dy, b.position.z + dz, angle, scale, originX, originY);

  const b00 = p(-hw, 0, -hd);
  const b10 = p(hw, 0, -hd);
  const b11 = p(hw, 0, hd);
  const b01 = p(-hw, 0, hd);

  const t00 = p(-hw, h, -hd);
  const t10 = p(hw, h, -hd);
  const t11 = p(hw, h, hd);
  const t01 = p(-hw, h, hd);

  const leftFace = `${b01.px.toFixed(1)},${b01.py.toFixed(1)} ${b11.px.toFixed(1)},${b11.py.toFixed(
    1,
  )} ${t11.px.toFixed(1)},${t11.py.toFixed(1)} ${t01.px.toFixed(1)},${t01.py.toFixed(1)}`;
  const rightFace = `${b11.px.toFixed(1)},${b11.py.toFixed(1)} ${b10.px.toFixed(1)},${b10.py.toFixed(
    1,
  )} ${t10.px.toFixed(1)},${t10.py.toFixed(1)} ${t11.px.toFixed(1)},${t11.py.toFixed(1)}`;
  const topFace = `${t00.px.toFixed(1)},${t00.py.toFixed(1)} ${t10.px.toFixed(1)},${t10.py.toFixed(
    1,
  )} ${t11.px.toFixed(1)},${t11.py.toFixed(1)} ${t01.px.toFixed(1)},${t01.py.toFixed(1)}`;

  const parts: string[] = [
    `<g data-repo="${escapeXml(b.name)}">`,
    `<title>${escapeXml(b.name)} (${escapeXml(b.primaryLanguage ?? 'Unspecified')}) — ${b.metrics.stars} stars</title>`,
    `<polygon points="${leftFace}" fill="${escapeXml(leftFill)}" stroke="${escapeXml(
      strokeColor,
    )}" stroke-width="0.7" stroke-linejoin="round" />`,
    `<polygon points="${rightFace}" fill="${escapeXml(rightFill)}" stroke="${escapeXml(
      strokeColor,
    )}" stroke-width="0.7" stroke-linejoin="round" />`,
    `<polygon points="${topFace}" fill="${escapeXml(topFill)}" stroke="${escapeXml(
      strokeColor,
    )}" stroke-width="0.7" stroke-linejoin="round" />`,
  ];

  // Window glow strip for active repositories
  if (b.illuminationLevel >= 0.6 && b.height >= 4) {
    const midY = h * 0.65;
    const w0 = p(-hw * 0.7, midY, hd);
    const w1 = p(hw * 0.7, midY, hd);
    parts.push(
      `<line x1="${w0.px.toFixed(1)}" y1="${w0.py.toFixed(1)}" x2="${w1.px.toFixed(
        1,
      )}" y2="${w1.py.toFixed(1)}" stroke="${escapeXml(
        theme.palette.windowLit,
      )}" stroke-width="1.3" stroke-opacity="0.85" />`,
    );
  }

  // Rooftop star spire
  if (b.hasStarMonument) {
    const tip = p(0, h + 1.4 + b.starMonumentTier * 0.7, 0);
    const roofCenter = p(0, h, 0);
    parts.push(
      `<line x1="${roofCenter.px.toFixed(1)}" y1="${roofCenter.py.toFixed(
        1,
      )}" x2="${tip.px.toFixed(1)}" y2="${tip.py.toFixed(1)}" stroke="${escapeXml(
        theme.palette.accent,
      )}" stroke-width="1.4" />`,
      `<circle cx="${tip.px.toFixed(1)}" cy="${tip.py.toFixed(1)}" r="2.2" fill="#E7B86A" />`,
    );
  }

  parts.push('</g>');
  void b00;
  return parts.join('');
}

/**
 * Generates a self-contained, GitHub-proxy-safe SVG representation of a GitCity model.
 * All user-controlled text is XML-escaped; zero scripts or external resources are included.
 */
export function renderCityToSvg(city: CityModel, options: SvgRenderOptions = {}): string {
  const width = Math.min(2400, Math.max(320, Math.round(options.width ?? 900)));
  const height = Math.min(1600, Math.max(200, Math.round(options.height ?? 480)));
  const theme = getThemeById(options.themeId ?? city.themeId);
  const angle = options.cameraAngle ?? 'isometric';
  const showStats = options.showStats ?? true;

  const skyTop = options.backgroundOverride ?? theme.palette.sky;
  const skyBottom = options.backgroundOverride ?? theme.palette.skyHorizon;

  const citySpan = Math.max(city.bounds.width, city.bounds.depth, 60);
  const scale = (Math.min(width, height) * 0.62) / citySpan;
  const originX = width * 0.5;
  const originY = showStats ? height * 0.56 : height * 0.58;

  // Ground diamond
  const gxMin = city.bounds.minX * 0.75;
  const gxMax = city.bounds.maxX * 0.75;
  const gzMin = city.bounds.minZ * 0.75;
  const gzMax = city.bounds.maxZ * 0.75;
  const g0 = projectPoint(gxMin, 0, gzMin, angle, scale, originX, originY);
  const g1 = projectPoint(gxMax, 0, gzMin, angle, scale, originX, originY);
  const g2 = projectPoint(gxMax, 0, gzMax, angle, scale, originX, originY);
  const g3 = projectPoint(gxMin, 0, gzMax, angle, scale, originX, originY);

  const groundPoints = `${g0.px.toFixed(1)},${g0.py.toFixed(1)} ${g1.px.toFixed(
    1,
  )},${g1.py.toFixed(1)} ${g2.px.toFixed(1)},${g2.py.toFixed(1)} ${g3.px.toFixed(
    1,
  )},${g3.py.toFixed(1)}`;

  // Roads
  const roadsSvg = city.roads
    .map((road) => {
      const r1 = projectPoint(road.x1, 0.05, road.z1, angle, scale, originX, originY);
      const r2 = projectPoint(road.x2, 0.05, road.z2, angle, scale, originX, originY);
      return `<line x1="${r1.px.toFixed(1)}" y1="${r1.py.toFixed(1)}" x2="${r2.px.toFixed(
        1,
      )}" y2="${r2.py.toFixed(1)}" stroke="${escapeXml(
        theme.palette.road,
      )}" stroke-width="${Math.max(1.5, road.width * scale * 0.7).toFixed(
        1,
      )}" stroke-linecap="round" stroke-opacity="0.7" />`;
    })
    .join('');

  // Painter's algorithm depth sort (back-to-front in isometric view: x + z ascending)
  const sortedBuildings = [...city.buildings].sort(
    (a, b) => a.position.x + a.position.z - (b.position.x + b.position.z),
  );

  const buildingsSvg = sortedBuildings
    .map((b) => renderIsometricBuilding(b, theme, angle, scale, originX, originY))
    .join('');

  // Energy towers
  const towersSvg = city.energyTowers
    .map((tower) => {
      const base = projectPoint(tower.position.x, 0, tower.position.z, angle, scale, originX, originY);
      const top = projectPoint(
        tower.position.x,
        tower.height * 0.9,
        tower.position.z,
        angle,
        scale,
        originX,
        originY,
      );
      return `<g><line x1="${base.px.toFixed(1)}" y1="${base.py.toFixed(1)}" x2="${top.px.toFixed(
        1,
      )}" y2="${top.py.toFixed(1)}" stroke="${escapeXml(
        theme.palette.accent,
      )}" stroke-width="3" stroke-linecap="round" /><circle cx="${top.px.toFixed(
        1,
      )}" cy="${top.py.toFixed(1)}" r="3.5" fill="${escapeXml(theme.palette.windowLit)}" /></g>`;
    })
    .join('');

  const safeTitle = escapeXml(
    city.isDemo ? `${city.username} (Demo City)` : `@${city.username} — GitCity`,
  );
  const safeSubtitle = escapeXml(
    `${city.cityTitle} · Lvl ${city.cityLevel} · ${theme.name}`,
  );
  const contribsLabel =
    city.stats.totalContributions !== null
      ? `${city.stats.totalContributions.toLocaleString('en-US')} contributions`
      : 'Calendar unavailable';

  const statsOverlay = showStats
    ? `
  <g transform="translate(24, 24)">
    <rect x="0" y="0" width="${Math.min(410, width - 48)}" height="74" rx="12" fill="${escapeXml(
      theme.palette.building,
    )}" fill-opacity="0.88" stroke="${escapeXml(theme.palette.accent)}" stroke-opacity="0.35" />
    <text x="16" y="28" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="16" font-weight="700" fill="${escapeXml(
      theme.palette.textOnCanvas,
    )}">${safeTitle}</text>
    <text x="16" y="48" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="12" fill="${escapeXml(
      theme.palette.textOnCanvas,
    )}" fill-opacity="0.78">${safeSubtitle}</text>
    <text x="16" y="64" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="${escapeXml(
      theme.palette.accent,
    )}">${city.stats.totalRepositories} repos · ${city.stats.totalStars} stars · ${escapeXml(
      contribsLabel,
    )}</text>
  </g>
  <g transform="translate(${width - 210}, ${height - 34})">
    <rect x="0" y="0" width="186" height="22" rx="6" fill="${escapeXml(
      theme.palette.building,
    )}" fill-opacity="0.78" />
    <text x="10" y="15" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10" fill="${escapeXml(
      theme.palette.textOnCanvas,
    )}">GitCity · Every Commit Builds</text>
  </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="gitcity-svg-title gitcity-svg-desc">
  <title id="gitcity-svg-title">${safeTitle}</title>
  <desc id="gitcity-svg-desc">${escapeXml(
    `Procedural GitHub contribution city for ${city.username} with ${city.stats.totalBuildings} structures across ${city.districts.length} technology districts.`,
  )}</desc>
  <defs>
    <linearGradient id="gitcity-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${escapeXml(skyTop)}" />
      <stop offset="100%" stop-color="${escapeXml(skyBottom)}" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#gitcity-sky)" />
  <polygon points="${groundPoints}" fill="${escapeXml(theme.palette.ground)}" stroke="${escapeXml(
    theme.palette.accent,
  )}" stroke-opacity="0.25" stroke-width="1.5" />
  ${roadsSvg}
  ${buildingsSvg}
  ${towersSvg}
  ${statsOverlay}
</svg>`;
}
