import { hasTheme } from '@gitcity/theme-sdk';
import { contributionSvgVariants } from './contribution-bundle.js';
import type { ParkAnimationStyle, ParkBackgroundStyle } from './contribution-park.js';

export const GITCITY_README_START = '<!-- GITCITY:START -->';
export const GITCITY_README_END = '<!-- GITCITY:END -->';

export type ProfileEmbedFormat = 'repo-svg' | 'repo-gif' | 'live-svg';

export interface GitCityEmbedInput {
  username: string;
  isDemo?: boolean;
  publicBaseUrl: string | null;
  format: ProfileEmbedFormat;
  layout: 'skyline' | 'park';
  theme: string;
  animation: ParkAnimationStyle;
  durationSec: number;
  background: ParkBackgroundStyle;
  width: number;
  height: number;
  labels: boolean;
  stats: boolean;
  branding: boolean;
  color?: string;
  year?: number | null;
}

export interface GitCityEmbedOutput {
  imageSrc: string | null;
  cityUrl: string | null;
  markdown: string;
  html: string;
  assetPaths: string[];
}

export function validatePublicHttpsUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  try {
    const url = new URL(input.trim());
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !host.includes('.') ||
      /^[\d.]+$/.test(host) ||
      /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(host) ||
      /\.(localhost|local|invalid)$/.test(host)
    ) {
      return null;
    }
    return url.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function buildCityDestinationUrl(
  publicBaseUrl: string | null,
  username: string,
  options: { isDemo?: boolean; year?: number | null; theme?: string | null } = {},
): string | null {
  const validBase = validatePublicHttpsUrl(publicBaseUrl);
  if (!validBase) return null;

  const path = options.isDemo ? '/demo' : `/city/${encodeURIComponent(username)}`;
  const params = new URLSearchParams();
  if (options.year) params.set('year', String(options.year));
  if (options.theme && hasTheme(options.theme)) params.set('theme', options.theme);
  const qs = params.toString();
  return `${validBase}${path}${qs ? `?${qs}` : ''}`;
}

export function buildGitCityEmbed(input: GitCityEmbedInput): GitCityEmbedOutput {
  const validBase = validatePublicHttpsUrl(input.publicBaseUrl);
  const cityUrl = buildCityDestinationUrl(validBase, input.username, {
    isDemo: input.isDemo,
    year: input.year,
    theme: input.theme,
  });

  const svgPath = 'assets/gitcity-contribution.svg';
  const gifPath = 'assets/gitcity-contribution.gif';
  const [systemSvg, lightSvg, darkSvg] = contributionSvgVariants(svgPath);

  let imageSrc: string | null = null;
  let assetPaths: string[] = [];

  if (input.format === 'repo-svg') {
    imageSrc = `./${systemSvg.path}`;
    assetPaths = [systemSvg.path, lightSvg.path, darkSvg.path];
  } else if (input.format === 'repo-gif') {
    imageSrc = `./${gifPath}`;
    assetPaths = [gifPath];
  } else if (validBase) {
    const endpoint =
      input.layout === 'skyline' ? '/api/svg/skyline' : '/api/svg/contribution-park/animated';
    const q = new URLSearchParams({
      username: input.username,
      theme: input.theme,
      width: String(input.width),
      height: String(input.height),
      animation: input.animation,
      duration: String(input.durationSec),
      background: input.background,
      labels: String(input.labels),
      stats: String(input.stats),
      branding: String(input.branding),
      require_calendar: 'true',
    });
    if (input.layout === 'skyline') q.set('link', 'false');
    if (input.color) q.set('color', input.color);
    if (input.year) q.set('year', String(input.year));
    if (input.isDemo) q.set('demo', 'true');
    imageSrc = `${validBase}${endpoint}?${q.toString()}`;
    assetPaths = [];
  }

  const altText = `Explore ${input.username}’s GitCity`;
  const escapedAlt = altText.replace(/"/g, '&quot;');
  const escapedHref = cityUrl ? cityUrl.replaceAll('&', '&amp;') : null;
  const escapedSrc = imageSrc ? imageSrc.replaceAll('&', '&amp;') : null;

  const imgMarkdown = imageSrc ? `![${altText}](${imageSrc})` : '';
  const markdown =
    cityUrl && imgMarkdown ? `[${imgMarkdown}](${cityUrl})` : imgMarkdown;

  const imgTag = escapedSrc
    ? `<img src="${escapedSrc}" alt="${escapedAlt}" width="${input.width}" />`
    : '';

  const innerHtml =
    input.format === 'repo-svg' && imgTag
      ? `<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="./${darkSvg.path}">\n  <source media="(prefers-color-scheme: light)" srcset="./${lightSvg.path}">\n  ${imgTag}\n</picture>`
      : imgTag;

  const html =
    escapedHref && innerHtml
      ? `<a href="${escapedHref}">\n  ${innerHtml}\n</a>`
      : innerHtml;

  return { imageSrc, cityUrl, markdown, html, assetPaths };
}

/**
 * Inserts or updates the marked GitCity README block cleanly without duplicating it
 * or altering the rest of the user's README content.
 */
export function upsertGitCityReadmeBlock(
  existingReadme: string | null | undefined,
  embedSnippet: string,
): { nextReadme: string; action: 'created' | 'inserted' | 'updated'; blockContent: string } {
  const blockContent = `${GITCITY_README_START}\n${embedSnippet.trim()}\n${GITCITY_README_END}`;
  const raw = (existingReadme ?? '').replace(/\r\n/g, '\n');

  if (!raw.trim()) {
    return {
      nextReadme: `${blockContent}\n`,
      action: 'created',
      blockContent,
    };
  }

  const blockRegex = /<!--\s*GITCITY:START\s*-->[\s\S]*?<!--\s*GITCITY:END\s*-->/g;
  const matches = raw.match(blockRegex);

  if (matches && matches.length > 0) {
    let replacedFirst = false;
    const next = raw
      .replace(blockRegex, () => {
        if (!replacedFirst) {
          replacedFirst = true;
          return blockContent;
        }
        return '';
      })
      .replace(/\n{3,}/g, '\n\n');
    return {
      nextReadme: next.endsWith('\n') ? next : `${next}\n`,
      action: 'updated',
      blockContent,
    };
  }

  const trimmedEnd = raw.replace(/\n+$/, '');
  return {
    nextReadme: `${trimmedEnd}\n\n${blockContent}\n`,
    action: 'inserted',
    blockContent,
  };
}

export interface WorkflowGeneratorInput {
  actionRef: string;
  username: string;
  format: 'repo-svg' | 'repo-gif';
  layout: 'skyline' | 'park';
  theme: string;
  animation: ParkAnimationStyle;
  durationSec: number;
  background: ParkBackgroundStyle;
  width: number;
  height: number;
  labels: boolean;
  stats: boolean;
  branding: boolean;
  color?: string;
  year?: number | null;
  isDemo?: boolean;
}

export function buildScheduledWorkflowYaml(input: WorkflowGeneratorInput): string {
  const ref = input.actionRef.trim();
  if (!/^[\w.-]+\/[\w.-]+@[\w./-]+$/.test(ref)) return '';

  const isSvg = input.format === 'repo-svg';
  const outputPath = isSvg ? 'assets/gitcity-contribution.svg' : 'assets/gitcity-contribution.gif';
  const [sysSvg, lightSvg, darkSvg] = contributionSvgVariants(outputPath);
  const trackedPaths = isSvg ? [sysSvg.path, lightSvg.path, darkSvg.path] : [outputPath];

  return `name: Update GitCity README
on:
  schedule:
    - cron: '17 */6 * * *'
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: gitcity-readme
  cancel-in-progress: true

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ${ref}
        with:
          username: '${input.username}'
          layout: '${input.layout}'
          theme: '${input.theme}'
          format: '${isSvg ? 'animated-svg' : 'gif'}'
          animation: '${input.animation}'
          duration: '${input.durationSec}'
          background: '${input.background}'${isSvg ? "\n          appearance_bundle: 'true'" : ''}
          width: '${input.width}'
          height: '${input.height}'
          show_labels: '${input.labels}'
          show_stats: '${input.stats}'
          show_branding: '${input.branding}'${input.color ? `\n          color: '${input.color}'` : ''}${input.year ? `\n          year: '${input.year}'` : ''}${input.isDemo ? "\n          demo: 'true'" : ''}
          github_token: \${{ secrets.GITCITY_TOKEN || github.token }}
          output_path: '${outputPath}'
          fallback_output_path: ''
          skyline_output_path: ''
      - name: Commit changed assets
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -- ${trackedPaths.join(' ')}
          if git diff --cached --quiet; then exit 0; fi
          git commit -m "chore: refresh GitCity contribution animation"
          git push`;
}
