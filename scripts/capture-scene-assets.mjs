/* global Buffer, Image, URL, document, window, navigator, WebGL2RenderingContext */
/* eslint-disable no-console */
/**
 * Regenerates the files the web app uses to open the 3D city quickly. Run it after changing anything
 * that alters the scene's shaders or look (scene components, @gitcity/renderer-3d, three.js):
 *
 *   pnpm build && node scripts/capture-scene-assets.mjs [shaders|previews] [preset or theme ...]
 *
 * shaders:  apps/web/src/assets/shaders/<preset>.json, every program the scene compiles
 * previews: apps/web/src/assets/previews/<theme>.webp and <theme>-hd.webp, stills of the demonstration city
 *
 * Out-of-date files are harmless: the city still opens, with a longer first load.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { evaluateAchievements } from '../packages/achievements/dist/index.js';
import { buildTimeline, generateCityModel } from '../packages/city-engine/dist/index.js';
import { createDemoDataset } from '../packages/data-normalizer/dist/index.js';
import { listThemes } from '../packages/theme-sdk/dist/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'apps/web/dist');
const [task = 'shaders', ...only] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// CPU cores that make the app start on each preset. Ultra is chosen by hand from High, and Battery
// saver compiles exactly what Low does, so it has no file.
const HARDWARE = { low: 2, balanced: 4, high: 8, ultra: 8 };

function demoResponse(themeId) {
  const dataset = createDemoDataset();
  return JSON.stringify({
    success: true,
    data: {
      city: generateCityModel(dataset, { themeId }),
      achievements: evaluateAchievements(dataset),
      timeline: buildTimeline(dataset, new Date().getUTCFullYear()),
    },
    meta: { requestId: 'capture', dataSource: 'demo', fetchedAt: dataset.fetchedAt, cached: false, stale: false },
  });
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(demoResponse(url.searchParams.get('theme') ?? 'emerald'));
    return;
  }
  let file = join(dist, url.pathname);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

/** Opens the demonstration city as a machine with a real GPU would, recording each linked program. */
async function openCity({ preset, theme, width, height }) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.addInitScript((cores) => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => cores });
    const gl = WebGL2RenderingContext.prototype;
    const wrap = (name, fn) => {
      const original = gl[name];
      gl[name] = function (...args) {
        return fn.call(this, (...a) => original.apply(this, a), ...args);
      };
    };
    const sources = new WeakMap();
    const programs = new WeakMap();
    const linked = (window.__programs = []);
    const entry = (p) => programs.get(p) ?? programs.set(p, { shaders: [], bindings: [] }).get(p);
    wrap('getParameter', (run, name) => (name === 0x9246 ? 'Hardware GPU' : run(name)));
    wrap('shaderSource', (run, shader, source) => {
      sources.set(shader, source);
      run(shader, source);
    });
    wrap('attachShader', (run, program, shader) => {
      entry(program).shaders.push(sources.get(shader));
      run(program, shader);
    });
    wrap('bindAttribLocation', (run, program, index, name) => {
      entry(program).bindings.push([index, name]);
      run(program, index, name);
    });
    wrap('linkProgram', (run, program) => {
      linked.push(entry(program));
      run(program);
    });
  }, HARDWARE[preset]);
  await page.goto(`${base}/demo?theme=${theme}${task === 'previews' ? '&labels=0' : ''}`);
  await page.getByTestId('floating-profile-card').waitFor();
  return { page, context };
}

/** Software rendering is slow, so wait until no new program has appeared for a while. */
async function settle(page, quietMs) {
  let count = -1;
  let since = Date.now();
  while (Date.now() - since < quietMs || count < 5) {
    await page.waitForTimeout(1000);
    const next = await page.evaluate(() => window.__programs.length);
    if (next !== count) {
      count = next;
      since = Date.now();
    }
  }
}

async function captureShaders(preset) {
  const { page, context } = await openCity({ preset, theme: 'emerald', width: 800, height: 420 });
  await settle(page, 15000);
  if (preset === 'ultra') {
    await page.getByRole('button', { name: 'Rendering quality' }).click();
    await page.getByRole('radio', { name: 'Ultra' }).click();
    await settle(page, 25000);
  }
  await page.getByRole('button', { name: 'Districts' }).click();
  await page.getByTestId('repo-list').getByRole('button').first().click(); // selection marker
  await settle(page, 10000);
  const recorded = await page.evaluate(() => window.__programs);
  await context.close();

  const index = (table) => {
    const seen = new Map();
    return (value, make = () => value) => {
      if (!seen.has(value)) {
        seen.set(value, table.length);
        table.push(make());
      }
      return seen.get(value);
    };
  };
  const lines = [];
  const shaders = [];
  const lineIndex = index(lines);
  const shaderIndex = index(shaders);
  const toShader = (source) => shaderIndex(source, () => source.split('\n').map((line) => lineIndex(line)));
  const programs = new Map();
  for (const { shaders: [vertex, fragment], bindings } of recorded) {
    const program = [toShader(vertex), toShader(fragment), bindings];
    programs.set(JSON.stringify(program), program);
  }
  const file = join(root, `apps/web/src/assets/shaders/${preset}.json`);
  writeFileSync(file, JSON.stringify({ lines, shaders, programs: [...programs.values()] }));
  console.log(preset, programs.size, 'programs');
}

async function capturePreview(theme) {
  const { page, context } = await openCity({ preset: 'high', theme, width: 2560, height: 1280 });
  page.setDefaultTimeout(240_000);
  await page.getByTestId('scene-progress').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Hide interface for screenshot mode' }).click();
  await settle(page, 25000);
  await page.addStyleTag({ content: '[data-testid="restore-ui-bar"]{display:none!important}' });
  const png = await page.screenshot({ timeout: 240_000 });
  await context.close();

  // Encode in a blank page: the browser has the WebP encoder.
  const encoder = await browser.newPage();
  const images = await encoder.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const encode = (width, height, quality) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const context2d = canvas.getContext('2d');
      context2d.imageSmoothingQuality = 'high';
      context2d.drawImage(image, 0, 0, width, height);
      return canvas.toDataURL('image/webp', quality).split(',')[1];
    };
    return { '': encode(1600, 800, 0.82), '-hd': encode(image.width, image.height, 0.88) };
  }, png.toString('base64'));
  await encoder.close();
  for (const [suffix, data] of Object.entries(images)) {
    writeFileSync(join(root, `apps/web/src/assets/previews/${theme}${suffix}.webp`), Buffer.from(data, 'base64'));
  }
  console.log('preview', theme);
}

if (task === 'shaders') {
  for (const preset of only.length ? only : Object.keys(HARDWARE)) await captureShaders(preset);
} else {
  for (const theme of only.length ? only : listThemes().map((t) => t.id)) await capturePreview(theme);
}
await browser.close();
server.close();
