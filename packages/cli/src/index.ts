import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateCityModel } from '@gitcity/city-engine';
import { createDemoDataset, normalizeGitHubFetchResult } from '@gitcity/data-normalizer';
import { GitHubClient, GitHubClientError } from '@gitcity/github-client';
import {
  contributionSvgVariants,
  extractParkSpecFromDataset,
  renderCityToSvg,
  renderContributionParkToGif,
  renderContributionParkToSvg,
  renderContributionSkylineToGif,
  renderContributionSkylineToSvg,
  type ParkAnimationStyle,
  type ParkBackgroundStyle,
} from '@gitcity/renderer-svg';
import { renderContributionParkToPngNode } from '@gitcity/renderer-svg/png-node';
import { hasTheme, listThemes, validateThemeManifest } from '@gitcity/theme-sdk';

export interface CliIo {
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (msg) => process.stdout.write(`${msg}\n`),
  stderr: (msg) => process.stderr.write(`${msg}\n`),
};

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string> } {
  const positional: string[] = [];
  const flags: Record<string, string> = {};

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]!;
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = 'true';
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function printUsage(io: CliIo): void {
  io.stdout(`GitCity CLI v1.0.0 — Every Commit Builds Your World

Usage:
  gitcity generate --username <user> [--theme <id>] [--year <YYYY>] [--output <file>] [--demo]
  gitcity export --username <user> --format skyline [--theme auto|github|github-dark|<theme-id>] [--animation wave|rise|pulse|chronological|none] [--link https://your-gitcity.app/city/<user>] [--width 900] [--output <file>]
  gitcity export --username <user> --format <svg|animated-svg|gif|png|json> [--park] [--theme <id>] [--width 960] [--height 240] [--animation wave|rise|pulse|chronological] [--background theme|dark|light|system|transparent] [--stats true|false] [--labels true|false] [--angle isometric|front|topdown] [--output <file>] [--demo]
  Both SVG layouts accept --duration <seconds>, --background <style>, --color "#RRGGBB",
  --labels <true|false>, --stats <true|false>, --branding <true|false>, and --require-calendar.
  Use --appearance-bundle --output <file.svg> to write System, Light, and Dark variants.
  gitcity themes list
  gitcity validate-theme <path-to-theme-dir-or-json>

Environment:
  GITHUB_TOKEN        GitHub token for GraphQL contribution calendar and repository commits
  GITHUB_API_URL      Optional override for GitHub REST API base URL
  GITHUB_GRAPHQL_URL  Optional override for GitHub GraphQL URL`);
}

export async function runCli(
  argv: string[],
  io: CliIo = DEFAULT_IO,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    printUsage(io);
    return 0;
  }

  const { positional, flags } = parseFlags(argv);
  const command = positional[0];

  if (command === 'themes' && positional[1] === 'list') {
    const themes = listThemes();
    for (const t of themes) {
      io.stdout(`${t.id.padEnd(14)} ${t.name} (${t.version}) — ${t.description}`);
    }
    return 0;
  }

  if (command === 'validate-theme') {
    const targetPath = positional[1] ?? flags.path;
    if (!targetPath) {
      io.stderr('Error: Provide a theme directory or theme.json file path.');
      return 2;
    }
    const resolved = resolve(targetPath);
    if (!existsSync(resolved)) {
      io.stderr(`Error: Path does not exist: ${resolved}`);
      return 2;
    }
    const stat = statSync(resolved);
    const manifestPath = stat.isDirectory() ? resolve(resolved, 'theme.json') : resolved;
    const themeDir = dirname(manifestPath);

    if (!existsSync(manifestPath)) {
      io.stderr(`Error: theme.json not found at ${manifestPath}`);
      return 2;
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(readFileSync(manifestPath, 'utf-8'));
    } catch (err) {
      io.stderr(`Error: Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`);
      return 2;
    }

    const validation = validateThemeManifest(rawJson);
    if (!validation.valid || !validation.theme) {
      io.stderr('Theme validation failed:');
      for (const e of validation.errors) {
        io.stderr(`  - ${e}`);
      }
      return 2;
    }

    for (const asset of validation.theme.assets) {
      const assetFull = resolve(themeDir, asset.path);
      if (!existsSync(assetFull)) {
        io.stderr(`Error: Referenced asset missing: ${asset.path}`);
        return 2;
      }
      const assetStat = statSync(assetFull);
      if (assetStat.size > asset.maxBytes) {
        io.stderr(`Error: Asset ${asset.path} exceeds maxBytes (${assetStat.size} > ${asset.maxBytes})`);
        return 2;
      }
    }

    io.stdout(`Theme "${validation.theme.id}" (${validation.theme.name} v${validation.theme.version}) is valid.`);
    return 0;
  }

  if (command === 'generate' || command === 'export') {
    const isDemo = flags.demo === 'true';
    const username = flags.username;
    if (!isDemo && !username) {
      io.stderr('Error: --username <github-username> is required (or pass --demo).');
      return 2;
    }

    const isSkyline = flags.format === 'skyline' || flags.layout === 'skyline';
    const isPark = flags.park === 'true' || flags.layout === 'park';
    const format = flags.format ?? (command === 'export' ? 'svg' : 'json');
    if (!['svg', 'animated-svg', 'gif', 'png', 'json', 'skyline'].includes(format)) {
      io.stderr(
        `Error: Unsupported format "${format}". Supported formats: svg, animated-svg, gif, png, json, skyline.`,
      );
      return 2;
    }

    const themeId = flags.theme ?? (isSkyline ? 'auto' : 'emerald');
    const skylineSpecialTheme = isSkyline && ['auto', 'github', 'github-dark'].includes(themeId);
    if (!skylineSpecialTheme && !hasTheme(themeId)) {
      io.stderr(`Error: Unknown theme "${themeId}". Run "gitcity themes list" to view available themes.`);
      return 2;
    }

    const isSkylineSvg = isSkyline && (format === 'skyline' || format === 'animated-svg' || format === 'svg');
    const isParkSvg = !isSkyline && (format === 'animated-svg' || (format === 'svg' && isPark));
    const appearanceBundle = flags['appearance-bundle'] === 'true';
    if (appearanceBundle && ((!isSkylineSvg && !isParkSvg) || !flags.output?.match(/\.svg$/i))) {
      io.stderr('Error: --appearance-bundle requires a contribution SVG layout and --output <file.svg>.');
      return 2;
    }

    const year = flags.year ? Number(flags.year) : null;
    if (year !== null && (!Number.isInteger(year) || year < 2008 || year > 2035)) {
      io.stderr('Error: --year must be a valid 4-digit year.');
      return 2;
    }

    try {
      const dataset = isDemo
        ? createDemoDataset()
        : normalizeGitHubFetchResult(
            await new GitHubClient({
              token: env.GITHUB_TOKEN,
              apiBaseUrl: env.GITHUB_API_URL,
              graphqlUrl: env.GITHUB_GRAPHQL_URL,
              allowLocalMockHosts: Boolean(env.GITHUB_API_URL || env.GITHUB_GRAPHQL_URL),
            }).fetchUserDataset(username!, { year }),
          );

      if (flags['require-calendar'] === 'true' && !dataset.calendar.available) {
        io.stderr('Contribution calendar unavailable. Check GITHUB_TOKEN and access to this GitHub profile.');
        return 1;
      }

      const city = generateCityModel(dataset, { themeId: hasTheme(themeId) ? themeId : 'emerald' });
      const parkMode = isPark || format === 'animated-svg' || format === 'gif' || format === 'png';
      const background = (flags.background ?? 'theme') as ParkBackgroundStyle;
      const duration = flags.duration ? Number(flags.duration) : undefined;
      const showBranding = flags.branding !== 'false';
      const showStats = flags.stats !== 'false';
      const animationStyle = (flags.animation ?? 'wave') as ParkAnimationStyle;
      let outputBytes: string | Uint8Array;

      if (format === 'json') {
        outputBytes = JSON.stringify(city, null, 2);
      } else if (isSkylineSvg || isParkSvg) {
        const spec = extractParkSpecFromDataset(dataset);
        const common = {
          accentColor: flags.color,
          showStats,
          showBranding,
        };
        const renderSvg = (targetBg: ParkBackgroundStyle) =>
          isSkylineSvg
            ? renderContributionSkylineToSvg(spec, {
                ...common,
                theme: themeId,
                animation: flags.animation === 'none' || format === 'svg' ? 'none' : animationStyle,
                width: flags.width ? Number(flags.width) : 900,
                height: flags.height ? Number(flags.height) : undefined,
                durationSec: duration,
                background: targetBg,
                showLabels: flags.labels === 'true',
                linkUrl: flags.link ?? null,
              })
            : renderContributionParkToSvg(spec, {
                ...common,
                themeId,
                width: flags.width ? Number(flags.width) : 960,
                height: flags.height ? Number(flags.height) : 240,
                animated: format === 'animated-svg',
                animationStyle,
                animationDurationSec: duration,
                background: targetBg,
                showLabels: flags.labels !== 'false',
              });
        if (appearanceBundle && flags.output) {
          const variants = contributionSvgVariants(resolve(flags.output));
          const files = variants.map(({ path, background: variantBg }) => ({
            path,
            svg: renderSvg(variantBg),
          }));
          for (const { path, svg } of files) {
            mkdirSync(dirname(path), { recursive: true });
            if (existsSync(path) && readFileSync(path, 'utf8') === svg) {
              io.stdout(`Unchanged: ${path}`);
              continue;
            }
            writeFileSync(path, svg, 'utf8');
            io.stdout(`Updated: ${path}`);
          }
          return 0;
        }
        outputBytes = renderSvg(background);
      } else if (parkMode || (isSkyline && (format === 'gif' || format === 'png'))) {
        const spec = extractParkSpecFromDataset(dataset);
        const rasterOptions = {
          themeId,
          width: flags.width ? Number(flags.width) : 960,
          height: flags.height ? Number(flags.height) : isSkyline ? 500 : 240,
          background,
          accentColor: flags.color,
        };
        if (format === 'gif') {
          const gifResult = isSkyline
            ? renderContributionSkylineToGif(spec, {
                ...rasterOptions,
                animationStyle,
                showStats,
                showLabels: flags.labels !== 'false',
                showBranding,
                durationSec: duration ?? 5.5,
                fps: flags.fps ? Number(flags.fps) : 12,
              })
            : renderContributionParkToGif(spec, {
                ...rasterOptions,
                animationStyle,
                showStats,
                showLabels: flags.labels !== 'false',
                showBranding,
                durationSec: duration ?? 5.5,
                fps: flags.fps ? Number(flags.fps) : 12,
              });
          outputBytes = gifResult.bytes;
        } else {
          outputBytes = await renderContributionParkToPngNode(spec, rasterOptions);
        }
      } else {
        outputBytes = renderCityToSvg(city, {
          themeId,
          width: flags.width ? Number(flags.width) : 900,
          height: flags.height ? Number(flags.height) : 480,
          showStats: flags.stats !== 'false',
          cameraAngle:
            flags.angle === 'front' || flags.angle === 'topdown' ? flags.angle : 'isometric',
        });
      }

      if (flags.output) {
        const outPath = resolve(flags.output);
        mkdirSync(dirname(outPath), { recursive: true });
        if (typeof outputBytes === 'string') {
          writeFileSync(outPath, outputBytes, 'utf-8');
        } else {
          writeFileSync(outPath, outputBytes);
        }
        io.stdout(`Generated ${format.toUpperCase()} for @${city.username} -> ${outPath}`);
      } else if (typeof outputBytes === 'string') {
        io.stdout(outputBytes);
      } else {
        io.stderr('Error: Binary formats (gif, png) require --output <file>.');
        return 2;
      }
      return 0;
    } catch (err) {
      if (err instanceof GitHubClientError) {
        io.stderr(`GitHub API Error [${err.code}]: ${err.message}`);
        return 1;
      }
      io.stderr(`Error: ${err instanceof Error ? err.message : String(err)}`);
      return 1;
    }
  }

  io.stderr(`Unknown command "${command}". Run "gitcity --help" for usage.`);
  return 2;
}
