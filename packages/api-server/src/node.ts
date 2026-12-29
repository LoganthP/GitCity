import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app.js';
import { loadServerConfig } from './config.js';

// Load a local .env (repo root or cwd) for `pnpm dev` / `node dist/node.js`. Values already
// present in the environment (Docker, Vercel, CI) always win.
const currentDirForEnv = dirname(fileURLToPath(import.meta.url));
for (const envPath of [resolve(process.cwd(), '.env'), resolve(currentDirForEnv, '../../../.env')]) {
  if (existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore malformed .env files; zod validation below reports bad values
    }
    break;
  }
}

const config = loadServerConfig();
const app = createApp({ config });

// In production / Docker self-hosting, serve the built frontend SPA when present
const currentDir = dirname(fileURLToPath(import.meta.url));
const candidateDistDirs = [
  resolve(currentDir, '../../../apps/web/dist'),
  resolve(process.cwd(), 'apps/web/dist'),
];
const webDistDir = candidateDistDirs.find((dir) => existsSync(resolve(dir, 'index.html')));

if (webDistDir) {
  const indexHtml = readFileSync(resolve(webDistDir, 'index.html'), 'utf-8');
  const staticRoot = relative(process.cwd(), webDistDir) || '.';
  app.use('/assets/*', serveStatic({ root: staticRoot }));
  app.use('/favicon.svg', serveStatic({ root: staticRoot }));
  app.get('*', (c) => {
    // Unknown API routes and missing hashed assets must 404 instead of returning the SPA shell,
    // otherwise browsers fail with a confusing "MIME type text/html" module error.
    if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/assets/')) {
      return c.notFound();
    }
    return c.html(indexHtml);
  });
}

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
  },
  (info) => {
    console.warn(
      JSON.stringify({
        level: 'info',
        msg: `GitCity server listening on http://0.0.0.0:${info.port}`,
        githubAuthConfigured: Boolean(config.githubToken),
        databaseConfigured: Boolean(config.databaseUrl),
        staticWebDir: webDistDir ?? null,
      }),
    );
  },
);

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `Port ${config.port} is already used by another program. Set a free PORT in .env (for example PORT=8787) and start GitCity again.`,
    );
  } else {
    console.error(err);
  }
  process.exit(1);
});
