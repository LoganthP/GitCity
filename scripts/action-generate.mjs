import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const actionPath = process.env.GITCITY_ACTION_PATH ?? process.cwd();
const cliEntry = pathToFileURL(resolve(actionPath, 'packages/cli/dist/index.js')).href;
const { runCli } = await import(cliEntry);
const rendererEntry = pathToFileURL(resolve(actionPath, 'packages/renderer-svg/dist/index.js')).href;
const { contributionSvgVariants } = await import(rendererEntry);

const username = process.env.GITCITY_USERNAME ?? '';
const theme = process.env.GITCITY_THEME ?? 'emerald';
const year = process.env.GITCITY_YEAR ?? '';
const format = process.env.GITCITY_FORMAT === 'animated-svg' ? 'animated-svg' : 'gif';
const animation = process.env.GITCITY_ANIMATION ?? 'wave';
const workspace = process.env.GITCITY_WORKSPACE ?? process.cwd();
const defaultOutput = format === 'animated-svg' ? 'assets/gitcity-contribution.svg' : 'assets/gitcity-contribution.gif';
const outputPath = resolve(workspace, process.env.GITCITY_OUTPUT || defaultOutput);
const fallbackOutput = process.env.GITCITY_FALLBACK_OUTPUT ?? 'assets/gitcity-contribution-static.svg';
const isSkyline = process.env.GITCITY_LAYOUT === 'skyline';
const width = process.env.GITCITY_WIDTH ?? (isSkyline ? '900' : '960');
const height = process.env.GITCITY_HEIGHT ?? (isSkyline ? (format === 'gif' ? '500' : '560') : '240');
const stats = process.env.GITCITY_STATS ?? 'true';

function writeIfChanged(target, tempFile) {
  const nextBuf = readFileSync(tempFile);
  const prevBuf = existsSync(target) ? readFileSync(target) : null;

  const unchanged =
    prevBuf !== null &&
    prevBuf.length === nextBuf.length &&
    prevBuf.every((byte, idx) => byte === nextBuf[idx]);

  if (unchanged) {
    process.stdout.write(`Unchanged: ${target} (skipped write)\n`);
    return false;
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, nextBuf);
  process.stdout.write(`Updated: ${target}\n`);
  return true;
}

const dataArgs = process.env.GITCITY_DEMO === 'true' ? ['--demo'] : ['--require-calendar'];
const commonArgs = [
  'export',
  ...dataArgs,
  '--username',
  username,
  '--theme',
  theme,
  '--width',
  width,
  '--height',
  height,
  '--background',
  process.env.GITCITY_BACKGROUND || 'theme',
  '--branding',
  process.env.GITCITY_BRANDING ?? 'true',
  '--stats',
  stats,
];
if (year) commonArgs.push('--year', year);
if (process.env.GITCITY_DURATION) commonArgs.push('--duration', process.env.GITCITY_DURATION);
if (process.env.GITCITY_LABELS) commonArgs.push('--labels', process.env.GITCITY_LABELS);
if (process.env.GITCITY_COLOR) commonArgs.push('--color', process.env.GITCITY_COLOR);

const layoutArgs = isSkyline ? ['--layout', 'skyline'] : ['--park'];
const primaryFormat = isSkyline && format === 'animated-svg' ? 'skyline' : format;
const primaryArgs = [
  ...commonArgs,
  ...layoutArgs,
  '--format',
  primaryFormat,
  '--animation',
  animation,
];
const useBundle = process.env.GITCITY_APPEARANCE_BUNDLE === 'true' && format === 'animated-svg';
const exports = [{ target: outputPath, args: primaryArgs, bundle: useBundle }];
if (fallbackOutput) {
  exports.push({
    target: resolve(workspace, fallbackOutput),
    args: [
      ...commonArgs,
      ...layoutArgs,
      '--format',
      isSkyline ? 'skyline' : 'svg',
      '--animation',
      'none',
    ],
  });
}

// 3. GitHub-style animated 3D contribution skyline (clickable via the README link)
const skylineRel = (process.env.GITCITY_SKYLINE_OUTPUT ?? '').trim();
if (skylineRel) {
  const skylinePath = resolve(workspace, skylineRel);
  const publicUrl = (process.env.GITCITY_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  const skylineArgs = [
    'export',
    ...dataArgs,
    '--username',
    username,
    '--format',
    'skyline',
    '--theme',
    process.env.GITCITY_SKYLINE_THEME || 'auto',
    '--animation',
    process.env.GITCITY_SKYLINE_ANIMATION || 'wave',
    '--stats',
    stats,
  ];
  if (year) skylineArgs.push('--year', year);
  if (/^https?:\/\//i.test(publicUrl)) {
    skylineArgs.push('--link', `${publicUrl}/city/${encodeURIComponent(username)}`);
  }
  exports.push({ target: skylinePath, args: skylineArgs });
}

function outputFiles(path, bundle) {
  return bundle ? contributionSvgVariants(path).map((variant) => variant.path) : [path];
}

function hasPreviousExport(path) {
  if (!existsSync(path)) return false;
  const contents = readFileSync(path, 'utf8');
  if (path.toLowerCase().endsWith('.svg')) {
    return /<svg[\s>]/i.test(contents) && /<\/svg>\s*$/i.test(contents);
  }
  return /^GIF8[79]a/.test(contents);
}

function isTemporaryGitHubError(message) {
  const status = /responded with HTTP (\d{3})/.exec(message);
  if (status && Number(status[1]) < 500) return false;
  return /^GitHub API Error \[(GITHUB_API_UNAVAILABLE|REQUEST_TIMEOUT)\]:/.test(message);
}

async function render(args) {
  const retryDelays = [15_000, 45_000];
  for (let attempt = 0; ; attempt += 1) {
    let temporaryFailure = false;
    const code = await runCli(args, {
      stdout: (message) => process.stdout.write(`${message}\n`),
      stderr: (message) => {
        process.stderr.write(`${message}\n`);
        temporaryFailure ||= isTemporaryGitHubError(message);
      },
    });
    if (code === 0 || !temporaryFailure || attempt === retryDelays.length) {
      return { code, temporaryFailure };
    }

    const waitMs = retryDelays[attempt];
    console.log(`Retrying GitHub contribution export in ${waitMs / 1000} seconds.`);
    await delay(waitMs);
  }
}

async function refresh() {
  const stage = mkdtempSync(join(tmpdir(), 'gitcity-export-'));
  try {
    const files = [];
    for (const [index, { target, args, bundle }] of exports.entries()) {
      const staged = join(stage, String(index), basename(target));
      const result = await render([
        ...args,
        ...(bundle ? ['--appearance-bundle'] : []),
        '--output',
        staged,
      ]);
      if (result.code !== 0) {
        const previous = exports.flatMap((item) => outputFiles(item.target, item.bundle));
        if (result.temporaryFailure && process.env.GITHUB_ACTIONS === 'true' && previous.every(hasPreviousExport)) {
          const warning = 'GitHub is temporarily unavailable. Kept the last complete GitCity export. The next scheduled run will try again.';
          console.warn(`::warning::${warning}`);
          return 0;
        }
        return result.code;
      }

      const stagedFiles = outputFiles(staged, bundle);
      const targets = outputFiles(target, bundle);
      files.push(...targets.map((path, i) => ({ path, staged: stagedFiles[i] })));
    }

    for (const file of files) writeIfChanged(file.path, file.staged);
    return 0;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

process.exitCode = await refresh();
