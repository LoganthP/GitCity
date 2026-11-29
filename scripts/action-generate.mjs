import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const actionPath = process.env.GITCITY_ACTION_PATH ?? process.cwd();
const cliEntry = pathToFileURL(resolve(actionPath, 'packages/cli/dist/index.js')).href;
const { runCli } = await import(cliEntry);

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
  rmSync(tempFile, { force: true });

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

async function generate(target, args) {
  const temporary = `${target}.tmp`;
  try {
    const code = await runCli([...args, '--output', temporary]);
    if (code !== 0) process.exitCode = code;
    else writeIfChanged(target, temporary);
    return code === 0;
  } finally {
    rmSync(temporary, { force: true });
  }
}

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
const primary = useBundle
  ? (await runCli([...primaryArgs, '--appearance-bundle', '--output', outputPath])) === 0
  : await generate(outputPath, primaryArgs);
if (!primary) process.exit(process.exitCode || 1);

if (fallbackOutput) {
  const fallback = await generate(resolve(workspace, fallbackOutput), [
    ...commonArgs,
    ...layoutArgs,
    '--format',
    isSkyline ? 'skyline' : 'svg',
    '--animation',
    'none',
  ]);
  if (!fallback) process.exit(process.exitCode || 1);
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
  const ok = await generate(skylinePath, skylineArgs);
  if (!ok) process.exit(process.exitCode || 1);
}
