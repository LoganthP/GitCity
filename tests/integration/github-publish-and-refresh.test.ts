import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, loadServerConfig } from '../../packages/api-server/src/index.js';
import { runCli } from '../../packages/cli/src/index.js';
import { GitHubClient } from '../../packages/github-client/src/index.js';
import { makeMockRepo, makeMockUser } from '../fixtures/githubFixtures.js';

interface MockRepoState {
  exists: boolean;
  isPrivate: boolean;
  canPush: boolean;
  branchProtected: boolean;
  defaultBranch: string;
  files: Map<string, string>; // path -> utf8 or base64 marker tracked in commits
  rawBlobs: Map<string, Buffer>;
  commits: Array<{ sha: string; message: string; files: string[]; tree: Record<string, string> }>;
  branches: Map<string, string>; // branch -> commitSha
  pulls: Array<{ number: number; title: string; head: string; base: string; html_url: string }>;
}

describe('GitHub App Publishing & Auto-Refresh Integration', () => {
  let mockServer: Server;
  let baseUrl = '';

  let authUserLogin = 'octocat';
  let repoState: MockRepoState;
  let calendarContributions = 42;
  let failGraphql = false;
  let commitCounter = 0;

  function resetMockGitHub() {
    authUserLogin = 'octocat';
    calendarContributions = 42;
    failGraphql = false;
    commitCounter = 1;
    const initReadme = '# Hello GitHub\n\nExisting profile intro.\n\n## Projects\nStay tuned.\n';
    const baseSha = 'sha-commit-0';
    repoState = {
      exists: true,
      isPrivate: false,
      canPush: true,
      branchProtected: false,
      defaultBranch: 'main',
      files: new Map([['README.md', initReadme]]),
      rawBlobs: new Map([['README.md', Buffer.from(initReadme, 'utf8')]]),
      commits: [
        {
          sha: baseSha,
          message: 'Initial commit',
          files: ['README.md'],
          tree: { 'README.md': 'blob-init' },
        },
      ],
      branches: new Map([['main', baseSha]]),
      pulls: [],
    };
  }

  beforeAll(async () => {
    resetMockGitHub();
    const blobs = new Map<string, Buffer>();

    mockServer = createServer((req, res) => {
      const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
      const path = urlObj.pathname;
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(Buffer.from(c)));
      req.on('end', () => {
        const bodyStr = Buffer.concat(chunks).toString('utf8');
        const bodyJson = bodyStr ? (JSON.parse(bodyStr) as Record<string, unknown>) : {};

        // OAuth token exchange
        if (path === '/login/oauth/access_token' && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              access_token: 'ghu_mock_user_token',
              token_type: 'bearer',
              scope: '',
            }),
          );
          return;
        }

        // GraphQL API (contribution calendar + repos)
        if (path === '/graphql' && req.method === 'POST') {
          if (failGraphql) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'GitHub GraphQL access denied in test' }));
            return;
          }
          const parsed = bodyJson as { query: string; variables: { login: string; after?: string | null } };
          const login = parsed.variables?.login || authUserLogin;
          if (parsed.query.includes('GitCityProfileAndCalendar')) {
            const mockBase = makeMockUser(login, { repositories: { totalCount: 1 } });
            res.writeHead(200, { 'Content-Type': 'application/json', 'x-ratelimit-remaining': '4995' });
            res.end(
              JSON.stringify({
                data: {
                  rateLimit: { remaining: 4995, resetAt: '2026-11-28T15:00:00Z' },
                  user: {
                    ...mockBase,
                    contributionsCollection: {
                      ...mockBase.contributionsCollection,
                      contributionCalendar: {
                        totalContributions: calendarContributions,
                        weeks: [
                          {
                            contributionDays: [
                              { date: '2026-01-04', contributionCount: 2, contributionLevel: 'FIRST_QUARTILE', weekday: 0 },
                              { date: '2026-01-05', contributionCount: Math.max(0, calendarContributions - 2), contributionLevel: 'FOURTH_QUARTILE', weekday: 1 },
                            ],
                          },
                        ],
                      },
                    },
                  },
                },
              }),
            );
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json', 'x-ratelimit-remaining': '4994' });
          res.end(
            JSON.stringify({
              data: {
                rateLimit: { remaining: 4994, resetAt: '2026-11-28T15:00:00Z' },
                user: {
                  repositories: {
                    totalCount: 1,
                    pageInfo: { hasNextPage: false, endCursor: null },
                    nodes: [
                      makeMockRepo({
                        id: 'R_gitcity_1',
                        name: 'gitcity',
                        nameWithOwner: `${login}/gitcity`,
                      }),
                    ],
                  },
                },
              },
            }),
          );
          return;
        }

        // REST: /user
        if (path === '/user' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              login: authUserLogin,
              name: `${authUserLogin} Dev`,
              avatar_url: `https://avatars.githubusercontent.com/u/1?v=4`,
              html_url: `${baseUrl}/${authUserLogin}`,
            }),
          );
          return;
        }

        // REST: /repos/:owner/:repo
        const repoMatch = path.match(/^\/repos\/([^/]+)\/([^/]+)$/);
        if (repoMatch && req.method === 'GET') {
          if (!repoState.exists) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Not Found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              default_branch: repoState.defaultBranch,
              private: repoState.isPrivate,
              html_url: `${baseUrl}/${authUserLogin}/${authUserLogin}`,
              permissions: { push: repoState.canPush, pull: true, admin: repoState.canPush },
            }),
          );
          return;
        }

        // REST: /repos/:owner/:repo/contents/*
        const contentsMatch = path.match(/^\/repos\/[^/]+\/[^/]+\/contents\/(.+)$/);
        if (contentsMatch && req.method === 'GET') {
          const filePath = decodeURIComponent(contentsMatch[1]!);
          const buf = repoState.rawBlobs.get(filePath);
          if (!buf) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Not Found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              sha: `blob-${filePath}`,
              encoding: 'base64',
              content: buf.toString('base64'),
            }),
          );
          return;
        }

        // Git Data API: GET /git/ref/heads/:branch
        const getRefMatch = path.match(/^\/repos\/[^/]+\/[^/]+\/git\/ref\/heads\/(.+)$/);
        if (getRefMatch && req.method === 'GET') {
          const branch = decodeURIComponent(getRefMatch[1]!);
          const sha = repoState.branches.get(branch);
          if (!sha) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Reference does not exist' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ object: { sha } }));
          return;
        }

        // Git Data API: GET /git/commits/:sha
        const getCommitMatch = path.match(/^\/repos\/[^/]+\/[^/]+\/git\/commits\/([^/]+)$/);
        if (getCommitMatch && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ sha: getCommitMatch[1], tree: { sha: `tree-${getCommitMatch[1]}` } }));
          return;
        }

        // Git Data API: POST /git/blobs
        if (path.endsWith('/git/blobs') && req.method === 'POST') {
          const sha = `blob-${blobs.size + 1}`;
          blobs.set(sha, Buffer.from(String(bodyJson.content ?? ''), 'base64'));
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ sha }));
          return;
        }

        // Git Data API: POST /git/trees
        if (path.endsWith('/git/trees') && req.method === 'POST') {
          const entries = (bodyJson.tree as Array<{ path: string; sha: string }>) ?? [];
          const treeSha = `tree-custom-${repoState.commits.length}`;
          (blobs as unknown as Map<string, unknown>).set(`__tree_${treeSha}`, entries as unknown as Buffer);
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ sha: treeSha }));
          return;
        }

        // Git Data API: POST /git/commits
        if (path.endsWith('/git/commits') && req.method === 'POST') {
          commitCounter += 1;
          const sha = `sha-commit-${commitCounter}`;
          const treeEntries =
            ((blobs as unknown as Map<string, unknown>).get(`__tree_${String(bodyJson.tree)}`) as Array<{
              path: string;
              sha: string;
            }>) ?? [];
          const treeRecord: Record<string, string> = {};
          const fileList: string[] = [];
          for (const entry of treeEntries) {
            treeRecord[entry.path] = entry.sha;
            fileList.push(entry.path);
          }
          repoState.commits.push({
            sha,
            message: String(bodyJson.message ?? ''),
            files: fileList,
            tree: treeRecord,
          });
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ sha, html_url: `${baseUrl}/${authUserLogin}/${authUserLogin}/commit/${sha}` }));
          return;
        }

        // Git Data API: PATCH /git/refs/heads/:branch
        const patchRefMatch = path.match(/^\/repos\/[^/]+\/[^/]+\/git\/refs\/heads\/(.+)$/);
        if (patchRefMatch && req.method === 'PATCH') {
          if (!repoState.canPush) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Resource not accessible by integration' }));
            return;
          }
          if (repoState.branchProtected) {
            res.writeHead(422, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Changes must be made through a pull request on protected branch.' }));
            return;
          }
          const branch = decodeURIComponent(patchRefMatch[1]!);
          const nextSha = String(bodyJson.sha ?? '');
          repoState.branches.set(branch, nextSha);
          const commit = repoState.commits.find((c) => c.sha === nextSha);
          if (commit) {
            for (const [fPath, bSha] of Object.entries(commit.tree)) {
              const buf = blobs.get(bSha);
              if (buf) {
                repoState.rawBlobs.set(fPath, buf);
                repoState.files.set(fPath, buf.toString('utf8'));
              }
            }
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ object: { sha: nextSha } }));
          return;
        }

        // Git Data API: POST /git/refs (create branch for PR)
        if (path.endsWith('/git/refs') && req.method === 'POST') {
          const ref = String(bodyJson.ref ?? '').replace('refs/heads/', '');
          const nextSha = String(bodyJson.sha ?? '');
          repoState.branches.set(ref, nextSha);
          const commit = repoState.commits.find((c) => c.sha === nextSha);
          if (commit) {
            for (const [fPath, bSha] of Object.entries(commit.tree)) {
              const buf = blobs.get(bSha);
              if (buf) {
                repoState.rawBlobs.set(fPath, buf);
                repoState.files.set(fPath, buf.toString('utf8'));
              }
            }
          }
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ref: `refs/heads/${ref}`, object: { sha: nextSha } }));
          return;
        }

        // REST: POST /pulls
        if (path.endsWith('/pulls') && req.method === 'POST') {
          const num = repoState.pulls.length + 1;
          const pr = {
            number: num,
            title: String(bodyJson.title ?? ''),
            head: String(bodyJson.head ?? ''),
            base: String(bodyJson.base ?? ''),
            html_url: `${baseUrl}/${authUserLogin}/${authUserLogin}/pull/${num}`,
          };
          repoState.pulls.push(pr);
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(pr));
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: `Unmocked endpoint ${req.method} ${path}` }));
      });
    });

    await new Promise<void>((resolve) => {
      mockServer.listen(0, '127.0.0.1', () => {
        const addr = mockServer.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    vi.useRealTimers();
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  });

  beforeEach(() => {
    resetMockGitHub();
    vi.useRealTimers();
  });

  function createTestApp(cacheTtlSeconds = 60) {
    const config = loadServerConfig({
      NODE_ENV: 'test',
      GITHUB_TOKEN: 'ghp_server_test_token',
      GITHUB_API_URL: baseUrl,
      GITHUB_GRAPHQL_URL: `${baseUrl}/graphql`,
      GITHUB_OAUTH_URL: `${baseUrl}/login/oauth`,
      GITHUB_WEB_URL: baseUrl,
      GITHUB_APP_CLIENT_ID: 'app-client-id',
      GITHUB_APP_CLIENT_SECRET: 'app-client-secret',
      GITHUB_APP_SLUG: 'gitcity-publisher',
      GITHUB_OAUTH_SESSION_SECRET: 'test-session-secret-0123456789abcdef',
      CACHE_TTL_SECONDS: String(cacheTtlSeconds),
      PUBLIC_APP_URL: 'https://gitcity.example.com',
    });
    const githubClient = new GitHubClient({
      token: 'ghp_server_test_token',
      apiBaseUrl: baseUrl,
      graphqlUrl: `${baseUrl}/graphql`,
      cacheTtlSeconds,
      allowLocalMockHosts: true,
    });
    return { config, app: createApp({ config, githubClient }) };
  }

  async function authenticateOAuthSession(app: ReturnType<typeof createApp>) {
    const loginRes = await app.request('/api/auth/github/login?returnTo=/city/octocat');
    expect(loginRes.status).toBe(302);
    const loc = new URL(loginRes.headers.get('location')!);
    const state = loc.searchParams.get('state')!;
    const setCookies = loginRes.headers.getSetCookie?.() ?? [loginRes.headers.get('set-cookie') ?? ''];
    const stateCookie = setCookies.find((c) => c.startsWith('gitcity_oauth_state='))!.split(';')[0]!;

    // Mismatched state must be rejected cleanly
    const badCb = await app.request('/api/auth/github/callback?code=abc&state=tampered', {
      headers: { Cookie: stateCookie },
    });
    expect(badCb.status).toBe(400);

    // Valid callback establishes encrypted HttpOnly session cookie
    const cbRes = await app.request(`/api/auth/github/callback?code=valid_code&state=${encodeURIComponent(state)}`, {
      headers: { Cookie: stateCookie },
    });
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get('location')).toContain('/city/octocat?gh_connected=1');
    const cbCookies = cbRes.headers.getSetCookie?.() ?? [cbRes.headers.get('set-cookie') ?? ''];
    return cbCookies.find((c) => c.startsWith('gitcity_gh_session='))!.split(';')[0]!;
  }

  it('publishes SVG bundle, re-publishes idempotently, publishes GIF, and publishes Live SVG without assets', async () => {
    const { app } = createTestApp();
    const sessionCookie = await authenticateOAuthSession(app);

    const statusRes = await app.request('/api/v1/github/profile-repo', {
      headers: { Cookie: sessionCookie },
    });
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      data: { configured: boolean; connected: boolean; repository: { fullName: string; defaultBranch: string } };
    };
    expect(statusJson.data.configured).toBe(true);
    expect(statusJson.data.connected).toBe(true);
    expect(statusJson.data.repository.fullName).toBe('octocat/octocat');
    expect(statusJson.data.repository.defaultBranch).toBe('main');

    // Reject localhost URL
    const badPreview = await app.request('/api/v1/github/publish/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'http://localhost:8088',
        format: 'repo-svg',
        layout: 'skyline',
      }),
    });
    expect(badPreview.status).toBe(400);

    // 1. Atomic SVG bundle + README + workflow in ONE commit
    const svgCommitRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'repo-svg',
        layout: 'skyline',
        themeId: 'github-dark',
        animation: 'wave',
        background: 'theme',
        includeWorkflow: true,
        commitMode: 'direct',
      }),
    });
    expect(svgCommitRes.status).toBe(200);
    expect(repoState.commits).toHaveLength(2); // 1 initial + 1 atomic publish
    expect(repoState.commits[1]!.files).toEqual([
      'assets/gitcity-contribution.svg',
      'assets/gitcity-contribution-light.svg',
      'assets/gitcity-contribution-dark.svg',
      'README.md',
      '.github/workflows/gitcity.yml',
    ]);

    const readmeAfterSvg = repoState.files.get('README.md')!;
    expect(readmeAfterSvg).toContain('# Hello GitHub');
    expect(readmeAfterSvg).toContain('## Projects');
    expect(readmeAfterSvg).toContain(
      '[![Explore octocat’s GitCity](./assets/gitcity-contribution.svg)](https://gitcity.example.com/city/octocat)',
    );
    expect(repoState.files.get('.github/workflows/gitcity.yml')).toContain("cron: '17 */6 * * *'");

    // 2. Re-publish with GIF updates marked block cleanly without duplicating markers
    const gifCommitRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'repo-gif',
        layout: 'skyline',
        themeId: 'github-dark',
        animation: 'wave',
        background: 'dark',
        includeWorkflow: true,
        commitMode: 'direct',
      }),
    });
    expect(gifCommitRes.status).toBe(200);
    expect(repoState.rawBlobs.get('assets/gitcity-contribution.gif')!.subarray(0, 6).toString('ascii')).toBe('GIF89a');
    expect(repoState.files.get('.github/workflows/gitcity.yml')).toContain("format: 'gif'");

    const readmeAfterGif = repoState.files.get('README.md')!;
    expect(readmeAfterGif.match(/<!-- GITCITY:START -->/g)?.length).toBe(1);
    expect(readmeAfterGif).toContain(
      '[![Explore octocat’s GitCity](./assets/gitcity-contribution.gif)](https://gitcity.example.com/city/octocat)',
    );
    expect(readmeAfterGif).not.toContain('./assets/gitcity-contribution.svg');
    expect(readmeAfterGif).toContain('Existing profile intro.');

    // 3. Live SVG updates README only with zero uploaded assets
    const liveCommitRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'live-svg',
        layout: 'skyline',
        themeId: 'auto',
        animation: 'wave',
        background: 'system',
        includeWorkflow: false,
        commitMode: 'direct',
      }),
    });
    expect(liveCommitRes.status).toBe(200);
    const liveCommitData = (await liveCommitRes.json()) as { data: { updatedPaths: string[]; cityUrl: string; imageSrc: string } };
    expect(liveCommitData.data.updatedPaths).toEqual(['README.md']);
    expect(liveCommitData.data.imageSrc).toContain('https://gitcity.example.com/api/svg/skyline?');
    expect(liveCommitData.data.cityUrl).toBe('https://gitcity.example.com/city/octocat');
  });

  it('offers Pull Request when branch blocks direct commits, and detects missing repo or insufficient permissions', async () => {
    const { app } = createTestApp();
    const sessionCookie = await authenticateOAuthSession(app);

    // Branch protected -> 409 BRANCH_PROTECTED -> PR fallback succeeds
    repoState.branchProtected = true;
    const blockedRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'live-svg',
        commitMode: 'direct',
      }),
    });
    expect(blockedRes.status).toBe(409);
    const blockedJson = (await blockedRes.json()) as { error: { code: string } };
    expect(blockedJson.error.code).toBe('BRANCH_PROTECTED');

    const prRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'live-svg',
        commitMode: 'pull_request',
      }),
    });
    expect(prRes.status).toBe(200);
    const prJson = (await prRes.json()) as { data: { mode: string; prNumber: number; prUrl: string } };
    expect(prJson.data.mode).toBe('pull_request');
    expect(prJson.data.prNumber).toBe(1);
    expect(repoState.pulls).toHaveLength(1);

    // Insufficient permissions
    repoState.branchProtected = false;
    repoState.canPush = false;
    const permRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'repo-svg',
        commitMode: 'direct',
      }),
    });
    expect(permRes.status).toBe(403);
    const permJson = (await permRes.json()) as { error: { code: string } };
    expect(permJson.error.code).toBe('INSUFFICIENT_PERMISSIONS');

    // Missing profile repository
    repoState.exists = false;
    const missingRes = await app.request('/api/v1/github/publish/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify({
        targetUsername: 'octocat',
        publicAppUrl: 'https://gitcity.example.com',
        format: 'repo-svg',
        commitMode: 'direct',
      }),
    });
    expect(missingRes.status).toBe(404);
    const missingJson = (await missingRes.json()) as { error: { code: string } };
    expect(missingJson.error.code).toBe('PROFILE_REPO_MISSING');
  });

  it('refreshes workflow SVG/GIF when contributions change, skips unchanged files, and preserves prior files on failure', async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'gitcity-wf-'));
    try {
      const cliBuilt = existsSync(join(process.cwd(), 'packages/cli/dist/index.js'));
      const env = {
        ...process.env,
        GITHUB_TOKEN: 'ghp_test',
        GITHUB_API_URL: baseUrl,
        GITHUB_GRAPHQL_URL: `${baseUrl}/graphql`,
        GITCITY_USERNAME: 'octocat',
        GITCITY_LAYOUT: 'skyline',
        GITCITY_THEME: 'github-dark',
        GITCITY_FORMAT: 'animated-svg',
        GITCITY_APPEARANCE_BUNDLE: 'true',
        GITCITY_OUTPUT: 'assets/gitcity-contribution.svg',
        GITCITY_FALLBACK_OUTPUT: '',
        GITCITY_SKYLINE_OUTPUT: '',
        GITCITY_WORKSPACE: tmpDir,
        GITCITY_ACTION_PATH: process.cwd(),
      };

      const runStep = async (format: 'animated-svg' | 'gif') => {
        if (cliBuilt) {
          return await new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
            const child = spawn(process.execPath, ['scripts/action-generate.mjs'], {
              cwd: process.cwd(),
              env: {
                ...env,
                GITCITY_FORMAT: format,
                GITCITY_OUTPUT:
                  format === 'gif'
                    ? 'assets/gitcity-contribution.gif'
                    : 'assets/gitcity-contribution.svg',
                GITCITY_APPEARANCE_BUNDLE: format === 'animated-svg' ? 'true' : 'false',
              },
            });
            let stdout = '';
            let stderr = '';
            child.stdout.on('data', (chunk) => {
              stdout += String(chunk);
            });
            child.stderr.on('data', (chunk) => {
              stderr += String(chunk);
            });
            child.on('close', (status) => resolve({ status, stdout, stderr }));
          });
        }
        const logs: string[] = [];
        const code = await runCli(
          [
            'export',
            '--require-calendar',
            '--username',
            'octocat',
            '--layout',
            'skyline',
            '--format',
            format === 'gif' ? 'gif' : 'skyline',
            ...(format === 'animated-svg' ? ['--appearance-bundle'] : []),
            '--output',
            join(tmpDir, format === 'gif' ? 'assets/gitcity-contribution.gif' : 'assets/gitcity-contribution.svg'),
          ],
          { stdout: (m) => logs.push(m), stderr: (m) => logs.push(m) },
          env,
        );
        return { status: code, stdout: logs.join('\n'), stderr: '' };
      };

      // 1. Initial run creates all 3 SVG variants
      const r1 = await runStep('animated-svg');
      expect(r1.status).toBe(0);
      const svgPath = join(tmpDir, 'assets/gitcity-contribution.svg');
      const initialSvg = readFileSync(svgPath, 'utf8');
      expect(initialSvg).toContain('42 contributions');

      // 2. Unchanged run skips rewrite (same file content)
      const r2 = await runStep('animated-svg');
      expect(r2.status).toBe(0);
      expect(readFileSync(svgPath, 'utf8')).toBe(initialSvg);
      expect(r2.stdout).toContain('Unchanged');

      // 3. Contribution added -> same file path updated with new total
      calendarContributions = 55;
      const r3 = await runStep('animated-svg');
      expect(r3.status).toBe(0);
      const updatedSvg = readFileSync(svgPath, 'utf8');
      expect(updatedSvg).toContain('55 contributions');
      expect(updatedSvg).not.toBe(initialSvg);

      // 4. GIF generation & contribution update
      mkdirSync(join(tmpDir, 'assets'), { recursive: true });
      const gif1 = await runStep('gif');
      expect(gif1.status).toBe(0);
      const gifPath = join(tmpDir, 'assets/gitcity-contribution.gif');
      const initialGif = readFileSync(gifPath);
      expect(initialGif.subarray(0, 6).toString('ascii')).toBe('GIF89a');

      // 5. GitHub API failure returns non-zero AND retains previous SVG & GIF intact!
      failGraphql = true;
      const failedRun = await runStep('animated-svg');
      expect(failedRun.status).not.toBe(0);
      expect(readFileSync(svgPath, 'utf8')).toBe(updatedSvg);
      expect(readFileSync(gifPath).equals(initialGif)).toBe(true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('refreshes Live SVG from GitHub after cache TTL expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));

    const { app } = createTestApp(60);
    calendarContributions = 42;
    const first = await app.request('/api/svg/skyline?username=octocat&require_calendar=true');
    expect(first.status).toBe(200);
    const firstSvg = await first.text();
    expect(firstSvg).toContain('42 contributions');

    // Add contribution while cache is warm -> still cached
    calendarContributions = 77;
    const duringCache = await app.request('/api/svg/skyline?username=octocat&require_calendar=true');
    expect(await duringCache.text()).toContain('42 contributions');

    // Advance past CACHE_TTL_SECONDS -> Live SVG re-fetches and shows 77 contributions
    vi.advanceTimersByTime(65_000);
    const refreshed = await app.request('/api/svg/skyline?username=octocat&require_calendar=true');
    expect(refreshed.status).toBe(200);
    const refreshedSvg = await refreshed.text();
    expect(refreshedSvg).toContain('77 contributions');
    expect(refreshed.headers.get('etag')).not.toBe(first.headers.get('etag'));
  });
});
