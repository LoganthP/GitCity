import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createApp,
  type CityPersistenceStore,
  type PublishedCityRecord,
} from '../../packages/api-server/src/index.js';
import { runCli } from '../../packages/cli/src/index.js';
import { GitHubClient } from '../../packages/github-client/src/index.js';
import type { CityCustomization } from '../../packages/shared-types/src/index.js';
import { makeMockRepo, makeMockUser } from '../fixtures/githubFixtures.js';

/**
 * Spins up an in-process mock GitHub GraphQL/REST server to test real HTTP pagination,
 * caching, rate limiting, ETag conditional requests, SVG rendering, and error handling.
 */
describe('API Server & CLI Integration', () => {
  let mockServer: Server;
  let baseUrl = '';
  let graphqlCallCount = 0;
  let simulateRateLimit = false;

  beforeAll(async () => {
    mockServer = createServer((req, res) => {
      if (req.url === '/graphql' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          graphqlCallCount += 1;
          if (simulateRateLimit) {
            res.writeHead(429, {
              'Content-Type': 'application/json',
              'Retry-After': '60',
              'x-ratelimit-remaining': '0',
            });
            res.end(JSON.stringify({ message: 'API rate limit exceeded' }));
            return;
          }

          const parsed = JSON.parse(body) as {
            query: string;
            variables: { login: string; after?: string | null };
          };
          const login = parsed.variables.login;

          if (login === 'missinguser404') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                data: { user: null },
                errors: [{ type: 'NOT_FOUND', message: `Could not resolve User "${login}"` }],
              }),
            );
            return;
          }

          if (parsed.query.includes('GitCityProfileAndCalendar')) {
            res.writeHead(200, {
              'Content-Type': 'application/json',
              'x-ratelimit-remaining': '4995',
            });
            res.end(
              JSON.stringify({
                data: {
                  rateLimit: { remaining: 4995, resetAt: '2026-11-28T15:00:00Z' },
                  user: makeMockUser(login, { repositories: { totalCount: 3 } }),
                },
              }),
            );
            return;
          }

          // Paginated repository query: page 1 -> 2 repos, page 2 -> 1 repo
          const cursor = parsed.variables.after;
          if (!cursor) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                data: {
                  rateLimit: { remaining: 4994, resetAt: '2026-11-28T15:00:00Z' },
                  user: {
                    repositories: {
                      pageInfo: { hasNextPage: true, endCursor: 'cursor-page-2' },
                      nodes: [
                        makeMockRepo({ id: 'R_p1_1', name: 'page1-ts', stargazerCount: 120 }),
                        makeMockRepo({
                          id: 'R_p1_2',
                          name: 'page1-py',
                          primaryLanguage: { name: 'Python', color: '#3572A5' },
                          stargazerCount: 40,
                        }),
                      ],
                    },
                  },
                },
              }),
            );
            return;
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              data: {
                rateLimit: { remaining: 4993, resetAt: '2026-11-28T15:00:00Z' },
                user: {
                  repositories: {
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [
                      makeMockRepo({
                        id: 'R_p2_1',
                        name: 'page2-rust',
                        primaryLanguage: { name: 'Rust', color: '#dea584' },
                        stargazerCount: 300,
                      }),
                    ],
                  },
                },
              },
            }),
          );
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      mockServer.listen(0, '127.0.0.1', () => {
        const addr = mockServer.address();
        if (addr && typeof addr !== 'string') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  });

  beforeEach(() => {
    graphqlCallCount = 0;
    simulateRateLimit = false;
  });

  function createTestApp(token: string | null = 'test-token', persistence?: CityPersistenceStore) {
    const client = new GitHubClient({
      token: token ?? undefined,
      apiBaseUrl: baseUrl,
      graphqlUrl: `${baseUrl}/graphql`,
      allowLocalMockHosts: true,
      cacheTtlSeconds: 600,
    });

    return createApp({
      githubClient: client,
      persistence,
      config: {
        githubToken: token ?? undefined,
        cacheTtlSeconds: 600,
        maxRepositories: 1000,
        defaultTheme: 'emerald',
        port: 8080,
        nodeEnv: 'test',
        allowedOrigins: ['http://localhost:5173'],
        rateLimitRpm: 120,
      },
    });
  }

  it('reports 503 degraded on /api/health when GITHUB_TOKEN is missing and 200 when configured', async () => {
    const unconfiguredApp = createTestApp(null);
    const resDegraded = await unconfiguredApp.request('/api/health');
    expect(resDegraded.status).toBe(503);
    const bodyDegraded = (await resDegraded.json()) as { success: boolean; data: { status: string } };
    expect(bodyDegraded.success).toBe(false);
    expect(bodyDegraded.data.status).toBe('degraded');

    const healthyApp = createTestApp('test-token');
    const resHealthy = await healthyApp.request('/api/health');
    expect(resHealthy.status).toBe(200);
    const bodyHealthy = (await resHealthy.json()) as { success: boolean; data: { status: string } };
    expect(bodyHealthy.success).toBe(true);
    expect(bodyHealthy.data.status).toBe('healthy');
  });

  it('paginates repositories, caches responses, and supports ETag 304 conditional requests', async () => {
    const app = createTestApp();

    const res1 = await app.request('/api/v1/city/octocat?theme=sakura');
    expect(res1.status).toBe(200);
    const etag = res1.headers.get('etag');
    expect(etag).toBeTruthy();

    const json1 = (await res1.json()) as {
      success: boolean;
      data: { username: string; themeId: string; buildings: Array<{ name: string }> };
      meta: { cached: boolean };
    };
    expect(json1.success).toBe(true);
    expect(json1.data.themeId).toBe('sakura');
    expect(json1.data.buildings).toHaveLength(3);
    expect(json1.data.buildings.map((b) => b.name)).toContain('page2-rust');
    expect(graphqlCallCount).toBe(3); // 1 profile + 2 repo pages

    // Second request uses cache (0 extra upstream GraphQL calls)
    const res2 = await app.request('/api/v1/city/octocat?theme=sakura');
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as { meta: { cached: boolean } };
    expect(json2.meta.cached).toBe(true);
    expect(graphqlCallCount).toBe(3);

    // Conditional request with ETag returns 304
    const res304 = await app.request('/api/v1/city/octocat?theme=sakura', {
      headers: { 'If-None-Match': etag! },
    });
    expect(res304.status).toBe(304);
  });

  it('returns proper HTTP status codes for invalid usernames, 404 users, and rate limits', async () => {
    const app = createTestApp();

    const badUser = await app.request('/api/v1/city/-bad--user');
    expect(badUser.status).toBe(400);

    const notFound = await app.request('/api/v1/city/missinguser404');
    expect(notFound.status).toBe(404);

    simulateRateLimit = true;
    const rateLimited = await app.request('/api/v1/city/anotheruser');
    expect(rateLimited.status).toBe(429);
    const errJson = (await rateLimited.json()) as { error: { code: string } };
    expect(errJson.error.code).toBe('GITHUB_RATE_LIMITED');
  });

  it('serves escaped SVG with image/svg+xml and security headers on /api/svg', async () => {
    const app = createTestApp();
    const res = await app.request('/api/svg?username=octocat&theme=neon&width=800&height=420');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");

    const svg = await res.text();
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('@octocat');
    expect(svg).not.toContain('<script>');
  });

  it('serves the animated 3D contribution skyline with a click-through city link', async () => {
    const app = createTestApp();
    const res = await app.request('/api/svg/skyline?username=octocat&theme=github-dark&animation=wave', {
      headers: { host: 'gitcity.example.app', 'x-forwarded-proto': 'https' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    expect(res.headers.get('cache-control')).toContain('max-age=600');
    const svg = await res.text();
    expect(svg).toContain('href="https://gitcity.example.app/city/octocat"');
    expect(svg).toContain('@keyframes gcw');
    expect(svg).toContain('Streaks');
    expect(svg).not.toContain('<script');

    const typoTheme = await app.request('/api/svg/skyline?username=octocat&theme=not-a-theme');
    expect(typoTheme.status).toBe(200);

    const badUser = await app.request('/api/svg/skyline?username=-bad--user');
    expect(badUser.status).toBe(400);

    const demo = await app.request('/api/svg/skyline?demo=true&animation=none');
    expect(demo.status).toBe(200);
    expect(await demo.text()).not.toContain('class="bar"');
  });

  it.each(['/api/svg/skyline', '/api/svg/contribution-park/animated'])(
    'serves an adaptive SVG and reports missing live calendar access at %s',
    async (endpoint) => {
      const app = createTestApp(null);
      const demo = await app.request(`${endpoint}?demo=true&background=system&require_calendar=true`);
      expect(demo.status).toBe(200);
      expect(demo.headers.get('content-type')).toContain('image/svg+xml');
      const svg = await demo.text();
      expect(svg).toContain('prefers-color-scheme: dark');
      expect(svg.toLowerCase()).toContain('#0d1117');

      const missing = await app.request(`${endpoint}?username=octocat&require_calendar=true`);
      expect(missing.status).toBe(503);
      expect(await missing.text()).toContain('Set GITHUB_TOKEN');
    },
  );

  it('supports contribution park data, static SVG, animated SVG, GIF, and PNG export endpoints', async () => {
    const app = createTestApp();

    const parkJsonRes = await app.request('/api/v1/contribution-park/octocat?year=2026');
    expect(parkJsonRes.status).toBe(200);
    const parkJson = (await parkJsonRes.json()) as {
      success: boolean;
      data: { username: string; available: boolean; tiles: unknown[] };
    };
    expect(parkJson.success).toBe(true);
    expect(parkJson.data.available).toBe(true);
    expect(parkJson.data.tiles.length).toBeGreaterThan(0);

    const staticSvgRes = await app.request('/api/svg/contribution-park?username=octocat&theme=emerald');
    expect(staticSvgRes.status).toBe(200);
    expect(staticSvgRes.headers.get('content-type')).toContain('image/svg+xml');
    const staticSvg = await staticSvgRes.text();
    expect(staticSvg).toContain('<svg');
    expect(staticSvg).not.toContain('@keyframes');

    const animSvgRes = await app.request(
      '/api/svg/contribution-park/animated?username=octocat&theme=sakura&animation=rise',
    );
    expect(animSvgRes.status).toBe(200);
    expect(animSvgRes.headers.get('content-type')).toContain('image/svg+xml');
    const animSvg = await animSvgRes.text();
    expect(animSvg).toContain('@keyframes gcTileAnim');

    const gifRes = await app.request(
      '/api/export/contribution-park?username=octocat&format=gif&theme=neon&width=640&height=200&duration=3&fps=10',
    );
    expect(gifRes.status).toBe(200);
    expect(gifRes.headers.get('content-type')).toBe('image/gif');
    const gifBuf = new Uint8Array(await gifRes.arrayBuffer());
    expect(String.fromCharCode(...gifBuf.slice(0, 6))).toBe('GIF89a');

    const pngRes = await app.request(
      '/api/export/contribution-park?username=octocat&format=png&theme=emerald&width=640&height=200',
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('content-type')).toBe('image/png');
    const pngBuf = new Uint8Array(await pngRes.arrayBuffer());
    expect(Array.from(pngBuf.slice(0, 4))).toEqual([137, 80, 78, 71]);
  });

  it('supports compare, timeline, and achievements endpoints', async () => {
    const app = createTestApp();
    const cmpRes = await app.request('/api/v1/compare?left=alice&right=bob&theme=emerald');
    expect(cmpRes.status).toBe(200);
    const cmpJson = (await cmpRes.json()) as {
      success: boolean;
      data: { metricDefinitions: unknown[] };
    };
    expect(cmpJson.success).toBe(true);
    expect(cmpJson.data.metricDefinitions.length).toBeGreaterThan(4);

    const tlRes = await app.request('/api/v1/timeline/alice?year=2026');
    expect(tlRes.status).toBe(200);

    const achRes = await app.request('/api/v1/achievements/alice');
    expect(achRes.status).toBe(200);
  });

  it('enforces authorization on optional persistence endpoints and returns 503 when disabled', async () => {
    const appNoDb = createTestApp();
    const noDbRes = await appNoDb.request('/api/v1/cities', { method: 'POST' });
    expect(noDbRes.status).toBe(503);

    const storeMap = new Map<string, { record: PublishedCityRecord; token: string }>();
    const memoryPersistence: CityPersistenceStore = {
      isEnabled: () => true,
      ping: async () => true,
      create: async (input) => {
        const id = '11111111-1111-4111-8111-111111111111';
        const record: PublishedCityRecord = {
          id,
          username: input.username,
          title: input.title,
          themeId: input.themeId,
          customization: input.customization as CityCustomization,
          createdAt: '2026-11-28T00:00:00Z',
          updatedAt: '2026-11-28T00:00:00Z',
        };
        storeMap.set(id, { record, token: 'secret-edit-token' });
        return { record, editToken: 'secret-edit-token' };
      },
      getById: async (id) => storeMap.get(id)?.record ?? null,
      update: async (id, token, patch) => {
        const item = storeMap.get(id);
        if (!item) return 'not_found';
        if (item.token !== token) return 'unauthorized';
        item.record = { ...item.record, ...patch };
        return item.record;
      },
      remove: async (id, token) => {
        const item = storeMap.get(id);
        if (!item) return 'not_found';
        if (item.token !== token) return 'unauthorized';
        storeMap.delete(id);
        return 'deleted';
      },
    };

    const appWithDb = createTestApp('test-token', memoryPersistence);
    const createRes = await appWithDb.request('/api/v1/cities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'octocat',
        title: 'My Saved City',
        themeId: 'emerald',
        customization: {},
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      data: { record: { id: string }; editToken: string };
    };

    const unauthPatch = await appWithDb.request(`/api/v1/cities/${created.data.record.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong-token' },
      body: JSON.stringify({ title: 'Hijacked' }),
    });
    expect(unauthPatch.status).toBe(403);

    const authDelete = await appWithDb.request(`/api/v1/cities/${created.data.record.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${created.data.editToken}` },
    });
    expect(authDelete.status).toBe(200);
  });

  it('executes CLI commands cleanly', async () => {
    const out: string[] = [];
    const err: string[] = [];
    const io = {
      stdout: (m: string) => out.push(m),
      stderr: (m: string) => err.push(m),
    };

    const listCode = await runCli(['themes', 'list'], io);
    expect(listCode).toBe(0);
    expect(out.join('\n')).toContain('sakura');

    const validateCode = await runCli(['validate-theme', 'themes/sakura/theme.json'], io);
    expect(validateCode).toBe(0);

    out.length = 0;
    const svgCode = await runCli(['export', '--demo', '--format', 'svg', '--theme', 'neon'], io);
    expect(svgCode).toBe(0);
    expect(out.join('\n')).toContain('<svg');

    const badCode = await runCli(['unknown-cmd'], io);
    expect(badCode).toBe(2);
    expect(err.join('\n')).toContain('Unknown command');
  });
});
