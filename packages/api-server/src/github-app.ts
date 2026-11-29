import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { ApiErrorCode } from '@gitcity/shared-types';
import type { ServerConfig } from './config.js';

export const GH_SESSION_COOKIE = 'gitcity_gh_session';
export const GH_OAUTH_STATE_COOKIE = 'gitcity_oauth_state';

export interface GitHubOAuthSession {
  accessToken: string;
  user: {
    login: string;
    name: string | null;
    avatarUrl: string;
    htmlUrl: string;
  };
  exp: number;
}

export interface GitHubOAuthStatePayload {
  state: string;
  returnTo: string;
  exp: number;
}

export interface ProfileRepoInspection {
  exists: boolean;
  owner: string;
  repo: string;
  fullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  canPush: boolean;
  htmlUrl: string;
  profileUrl: string;
  createRepoUrl: string;
  installAppUrl: string | null;
  readmeSha: string | null;
  existingReadme: string | null;
  workflowExists: boolean;
  workflowSha: string | null;
}

export interface AtomicPublishFile {
  path: string;
  content: string | Uint8Array;
}

export interface AtomicPublishResult {
  mode: 'direct' | 'pull_request';
  repository: string;
  branch: string;
  commitSha: string;
  commitUrl: string;
  prUrl: string | null;
  prNumber: number | null;
  profileUrl: string;
  updatedPaths: string[];
}

export class GitHubAppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ApiErrorCode,
    status: number,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'GitHubAppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const fallbackEphemeralSecret = randomBytes(32);

function deriveEncryptionKey(config: ServerConfig): Buffer {
  const source = config.githubOAuthSessionSecret || config.githubAppClientSecret;
  if (!source) {
    return fallbackEphemeralSecret;
  }
  return createHash('sha256').update(`gitcity:session:${source}`).digest();
}

export function sealPayload(payload: unknown, config: ServerConfig): string {
  const key = deriveEncryptionKey(config);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealPayload<T>(token: string | undefined, config: ServerConfig): T | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0]!, 'base64url');
    const tag = Buffer.from(parts[1]!, 'base64url');
    const encrypted = Buffer.from(parts[2]!, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', deriveEncryptionKey(config), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as T & { exp?: number };
    if (typeof parsed.exp === 'number' && parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isHttpsRequest(c: Context): boolean {
  const forwardedProto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto) return forwardedProto === 'https';
  return c.req.url.startsWith('https://');
}

export function readOAuthSession(c: Context, config: ServerConfig): GitHubOAuthSession | null {
  const cookie = getCookie(c, GH_SESSION_COOKIE);
  const session = unsealPayload<GitHubOAuthSession>(cookie, config);
  if (!session?.accessToken || !session?.user?.login) return null;
  return session;
}

export function writeOAuthSessionCookie(
  c: Context,
  session: GitHubOAuthSession,
  config: ServerConfig,
): void {
  setCookie(c, GH_SESSION_COOKIE, sealPayload(session, config), {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(c),
    path: '/',
    maxAge: 60 * 60 * 8,
  });
}

export function clearOAuthSessionCookie(c: Context, _config: ServerConfig): void {
  deleteCookie(c, GH_SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(c),
    path: '/',
  });
}

export function sanitizeReturnTo(raw: string | undefined, fallback = '/'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  return trimmed;
}

export function writeOAuthStateCookie(
  c: Context,
  payload: GitHubOAuthStatePayload,
  config: ServerConfig,
): void {
  setCookie(c, GH_OAUTH_STATE_COOKIE, sealPayload(payload, config), {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(c),
    path: '/',
    maxAge: 60 * 10,
  });
}

export function readAndClearOAuthStateCookie(
  c: Context,
  config: ServerConfig,
): GitHubOAuthStatePayload | null {
  const raw = getCookie(c, GH_OAUTH_STATE_COOKIE);
  deleteCookie(c, GH_OAUTH_STATE_COOKIE, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(c),
    path: '/',
  });
  return unsealPayload<GitHubOAuthStatePayload>(raw, config);
}

export function isGitHubAppConfigured(config: ServerConfig): boolean {
  return Boolean(config.githubAppClientId && config.githubAppClientSecret);
}

export function buildGitHubAppInstallUrl(config: ServerConfig): string | null {
  if (config.githubAppSlug) {
    return `${config.githubWebUrl}/apps/${encodeURIComponent(config.githubAppSlug)}/installations/new`;
  }
  return null;
}

export function buildOAuthAuthorizeUrl(
  config: ServerConfig,
  redirectUri: string,
  state: string,
): string {
  if (!config.githubAppClientId) {
    throw new GitHubAppError(
      'GITHUB_APP_NOT_CONFIGURED',
      503,
      'GitHub App publishing is not configured on this server.',
    );
  }
  const url = new URL(`${config.githubOAuthUrl}/authorize`);
  url.searchParams.set('client_id', config.githubAppClientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  return url.toString();
}

async function githubFetch(
  url: string,
  init: RequestInit & { accessToken?: string },
): Promise<{ status: number; ok: boolean; json: unknown; message: string }> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/vnd.github+json');
  headers.set('User-Agent', 'GitCity-Publisher/1.0');
  if (init.accessToken) {
    headers.set('Authorization', `Bearer ${init.accessToken}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new GitHubAppError(
      'GITHUB_API_UNAVAILABLE',
      502,
      `Failed to contact GitHub: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const text = await response.text().catch(() => '');
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { message: text };
    }
  }
  const msg =
    typeof (json as { message?: unknown } | null)?.message === 'string'
      ? ((json as { message: string }).message)
      : response.statusText || `HTTP ${response.status}`;

  return { status: response.status, ok: response.ok, json, message: msg };
}

export async function exchangeOAuthCode(
  config: ServerConfig,
  code: string,
  redirectUri: string,
): Promise<{ accessToken: string }> {
  if (!config.githubAppClientId || !config.githubAppClientSecret) {
    throw new GitHubAppError(
      'GITHUB_APP_NOT_CONFIGURED',
      503,
      'GitHub App credentials are missing on the server.',
    );
  }

  const res = await githubFetch(`${config.githubOAuthUrl}/access_token`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: JSON.stringify({
      client_id: config.githubAppClientId,
      client_secret: config.githubAppClientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  const body = (res.json ?? {}) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !body.access_token) {
    throw new GitHubAppError(
      'UNAUTHORIZED',
      401,
      body.error_description || body.error || `GitHub OAuth token exchange failed: ${res.message}`,
    );
  }
  return { accessToken: body.access_token };
}

export async function fetchAuthenticatedUser(
  config: ServerConfig,
  accessToken: string,
): Promise<GitHubOAuthSession['user']> {
  const apiBase = config.githubApiUrl || 'https://api.github.com';
  const res = await githubFetch(`${apiBase}/user`, {
    method: 'GET',
    accessToken,
  });
  const body = (res.json ?? {}) as {
    login?: string;
    name?: string | null;
    avatar_url?: string;
    html_url?: string;
  };
  if (!res.ok || !body.login) {
    throw new GitHubAppError(
      'UNAUTHORIZED',
      401,
      `Could not verify signed-in GitHub user: ${res.message}`,
    );
  }
  return {
    login: body.login,
    name: body.name ?? null,
    avatarUrl: body.avatar_url ?? '',
    htmlUrl: body.html_url ?? `${config.githubWebUrl}/${encodeURIComponent(body.login)}`,
  };
}

function classifyGitHubWriteError(
  status: number,
  message: string,
  config: ServerConfig,
  hasWorkflowFile: boolean,
): GitHubAppError {
  const lower = message.toLowerCase();
  const installUrl = buildGitHubAppInstallUrl(config);

  if (
    hasWorkflowFile &&
    (lower.includes('workflow') || lower.includes('refusing to allow'))
  ) {
    return new GitHubAppError(
      'INSUFFICIENT_PERMISSIONS',
      403,
      'GitHub App access does not include Workflows write permission to create .github/workflows/gitcity.yml. Disable the workflow checkbox to publish your image and README now, or grant Workflows permission in GitHub App settings.',
      { installUrl, missingWorkflowPermission: true },
    );
  }

  if (
    lower.includes('protected branch') ||
    lower.includes('pull request') ||
    lower.includes('required status check') ||
    lower.includes('rule violation') ||
    lower.includes('repository rule') ||
    status === 422 ||
    status === 409
  ) {
    return new GitHubAppError(
      'BRANCH_PROTECTED',
      409,
      `Direct commits to this branch are blocked (${message}). You can open a Pull Request instead.`,
      { canOpenPullRequest: true },
    );
  }

  if (status === 401) {
    return new GitHubAppError(
      'UNAUTHORIZED',
      401,
      'Your GitHub session expired or was revoked. Reconnect GitHub to continue.',
    );
  }

  if (
    status === 403 ||
    lower.includes('not accessible by integration') ||
    lower.includes('push access') ||
    lower.includes('permission')
  ) {
    return new GitHubAppError(
      'INSUFFICIENT_PERMISSIONS',
      403,
      `GitHub App lacks write access to your profile repository (${message}). Grant repository access and try again.`,
      { installUrl },
    );
  }

  return new GitHubAppError('GITHUB_PUBLISH_FAILED', 502, `GitHub API error: ${message}`);
}

export async function inspectProfileRepository(
  config: ServerConfig,
  accessToken: string,
  login: string,
): Promise<ProfileRepoInspection> {
  const apiBase = config.githubApiUrl || 'https://api.github.com';
  const encodedLogin = encodeURIComponent(login);
  const installAppUrl = buildGitHubAppInstallUrl(config);
  const createRepoUrl = `${config.githubWebUrl}/new?name=${encodedLogin}`;
  const profileUrl = `${config.githubWebUrl}/${encodedLogin}`;

  const repoRes = await githubFetch(`${apiBase}/repos/${encodedLogin}/${encodedLogin}`, {
    method: 'GET',
    accessToken,
  });

  if (repoRes.status === 404) {
    return {
      exists: false,
      owner: login,
      repo: login,
      fullName: `${login}/${login}`,
      defaultBranch: 'main',
      isPrivate: false,
      canPush: false,
      htmlUrl: `${config.githubWebUrl}/${encodedLogin}/${encodedLogin}`,
      profileUrl,
      createRepoUrl,
      installAppUrl,
      readmeSha: null,
      existingReadme: null,
      workflowExists: false,
      workflowSha: null,
    };
  }

  if (repoRes.status === 401 || repoRes.status === 403) {
    throw classifyGitHubWriteError(repoRes.status, repoRes.message, config, false);
  }

  if (!repoRes.ok) {
    throw new GitHubAppError(
      'GITHUB_API_UNAVAILABLE',
      502,
      `Failed to inspect ${login}/${login}: ${repoRes.message}`,
    );
  }

  const repoBody = (repoRes.json ?? {}) as {
    default_branch?: string;
    private?: boolean;
    html_url?: string;
    permissions?: { push?: boolean; admin?: boolean; maintain?: boolean };
  };
  const defaultBranch = repoBody.default_branch || 'main';
  const canPush = repoBody.permissions?.push ?? repoBody.permissions?.admin ?? repoBody.permissions?.maintain ?? true;

  const fetchContentFile = async (
    filePath: string,
  ): Promise<{ sha: string | null; text: string | null; exists: boolean }> => {
    const fileRes = await githubFetch(
      `${apiBase}/repos/${encodedLogin}/${encodedLogin}/contents/${filePath}?ref=${encodeURIComponent(defaultBranch)}`,
      { method: 'GET', accessToken },
    );
    if (fileRes.status === 404) {
      return { sha: null, text: null, exists: false };
    }
    if (!fileRes.ok) {
      return { sha: null, text: null, exists: false };
    }
    const fileBody = (fileRes.json ?? {}) as { sha?: string; content?: string; encoding?: string };
    const decoded =
      fileBody.content && fileBody.encoding === 'base64'
        ? Buffer.from(fileBody.content.replace(/\s+/g, ''), 'base64').toString('utf8')
        : null;
    return { sha: fileBody.sha ?? null, text: decoded, exists: true };
  };

  const [readme, workflow] = await Promise.all([
    fetchContentFile('README.md'),
    fetchContentFile('.github/workflows/gitcity.yml'),
  ]);

  return {
    exists: true,
    owner: login,
    repo: login,
    fullName: `${login}/${login}`,
    defaultBranch,
    isPrivate: Boolean(repoBody.private),
    canPush: Boolean(canPush),
    htmlUrl: repoBody.html_url || `${config.githubWebUrl}/${encodedLogin}/${encodedLogin}`,
    profileUrl,
    createRepoUrl,
    installAppUrl,
    readmeSha: readme.sha,
    existingReadme: readme.text,
    workflowExists: workflow.exists,
    workflowSha: workflow.sha,
  };
}

export async function publishFilesAtomically(
  config: ServerConfig,
  accessToken: string,
  params: {
    owner: string;
    repo: string;
    defaultBranch: string;
    commitMessage: string;
    files: AtomicPublishFile[];
    mode: 'direct' | 'pull_request';
    prTitle?: string;
    prBody?: string;
  },
): Promise<AtomicPublishResult> {
  const apiBase = config.githubApiUrl || 'https://api.github.com';
  const encodedOwner = encodeURIComponent(params.owner);
  const encodedRepo = encodeURIComponent(params.repo);
  const encodedBranch = params.defaultBranch
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  const repoApi = `${apiBase}/repos/${encodedOwner}/${encodedRepo}`;
  const hasWorkflowFile = params.files.some((f) => f.path.startsWith('.github/workflows/'));
  const profileUrl = `${config.githubWebUrl}/${encodedOwner}`;

  // 1. Resolve current branch HEAD commit + base tree
  let refRes = await githubFetch(`${repoApi}/git/ref/heads/${encodedBranch}`, {
    method: 'GET',
    accessToken,
  });

  // Handle brand-new empty repository cleanly by seeding README or first file via Contents API
  if (refRes.status === 404 || refRes.status === 409) {
    const first = params.files[0];
    if (!first) {
      throw new GitHubAppError('VALIDATION_ERROR', 400, 'No files provided to publish.');
    }
    const seedRes = await githubFetch(`${repoApi}/contents/${first.path}`, {
      method: 'PUT',
      accessToken,
      body: JSON.stringify({
        message: params.files.length === 1 ? params.commitMessage : 'Initialize profile repository',
        content: Buffer.from(first.content).toString('base64'),
        branch: params.defaultBranch,
      }),
    });
    if (!seedRes.ok) {
      throw classifyGitHubWriteError(seedRes.status, seedRes.message, config, first.path.startsWith('.github/workflows/'));
    }
    if (params.files.length === 1) {
      const seedBody = (seedRes.json ?? {}) as { commit?: { sha?: string; html_url?: string } };
      const sha = seedBody.commit?.sha || '';
      return {
        mode: 'direct',
        repository: `${params.owner}/${params.repo}`,
        branch: params.defaultBranch,
        commitSha: sha,
        commitUrl:
          seedBody.commit?.html_url || `${config.githubWebUrl}/${encodedOwner}/${encodedRepo}/commit/${sha}`,
        prUrl: null,
        prNumber: null,
        profileUrl,
        updatedPaths: [first.path],
      };
    }
    refRes = await githubFetch(`${repoApi}/git/ref/heads/${encodedBranch}`, {
      method: 'GET',
      accessToken,
    });
  }

  if (!refRes.ok) {
    throw classifyGitHubWriteError(refRes.status, refRes.message, config, hasWorkflowFile);
  }

  const refBody = (refRes.json ?? {}) as { object?: { sha?: string } };
  const baseCommitSha = refBody.object?.sha;
  if (!baseCommitSha) {
    throw new GitHubAppError('GITHUB_PUBLISH_FAILED', 502, 'Could not determine base commit SHA.');
  }

  const baseCommitRes = await githubFetch(`${repoApi}/git/commits/${baseCommitSha}`, {
    method: 'GET',
    accessToken,
  });
  if (!baseCommitRes.ok) {
    throw classifyGitHubWriteError(baseCommitRes.status, baseCommitRes.message, config, hasWorkflowFile);
  }
  const baseTreeSha = (baseCommitRes.json as { tree?: { sha?: string } } | null)?.tree?.sha;
  if (!baseTreeSha) {
    throw new GitHubAppError('GITHUB_PUBLISH_FAILED', 502, 'Could not determine base tree SHA.');
  }

  // 2. Create blobs for all assets + README (+ optional workflow)
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  for (const file of params.files) {
    const blobRes = await githubFetch(`${repoApi}/git/blobs`, {
      method: 'POST',
      accessToken,
      body: JSON.stringify({
        content: Buffer.from(file.content).toString('base64'),
        encoding: 'base64',
      }),
    });
    if (!blobRes.ok) {
      throw classifyGitHubWriteError(blobRes.status, blobRes.message, config, file.path.startsWith('.github/workflows/'));
    }
    const blobSha = (blobRes.json as { sha?: string } | null)?.sha;
    if (!blobSha) {
      throw new GitHubAppError('GITHUB_PUBLISH_FAILED', 502, `Missing blob SHA for ${file.path}`);
    }
    treeEntries.push({ path: file.path, mode: '100644', type: 'blob', sha: blobSha });
  }

  // 3. Create single tree + single atomic commit
  const treeRes = await githubFetch(`${repoApi}/git/trees`, {
    method: 'POST',
    accessToken,
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries,
    }),
  });
  if (!treeRes.ok) {
    throw classifyGitHubWriteError(treeRes.status, treeRes.message, config, hasWorkflowFile);
  }
  const newTreeSha = (treeRes.json as { sha?: string } | null)?.sha;
  if (!newTreeSha) {
    throw new GitHubAppError('GITHUB_PUBLISH_FAILED', 502, 'GitHub did not return a tree SHA.');
  }

  const commitRes = await githubFetch(`${repoApi}/git/commits`, {
    method: 'POST',
    accessToken,
    body: JSON.stringify({
      message: params.commitMessage,
      tree: newTreeSha,
      parents: [baseCommitSha],
    }),
  });
  if (!commitRes.ok) {
    throw classifyGitHubWriteError(commitRes.status, commitRes.message, config, hasWorkflowFile);
  }
  const commitBody = (commitRes.json ?? {}) as { sha?: string; html_url?: string };
  const newCommitSha = commitBody.sha;
  if (!newCommitSha) {
    throw new GitHubAppError('GITHUB_PUBLISH_FAILED', 502, 'GitHub did not return a commit SHA.');
  }

  const commitUrl =
    commitBody.html_url || `${config.githubWebUrl}/${encodedOwner}/${encodedRepo}/commit/${newCommitSha}`;

  // 4a. Direct fast-forward update on default branch
  if (params.mode === 'direct') {
    const updateRefRes = await githubFetch(`${repoApi}/git/refs/heads/${encodedBranch}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ sha: newCommitSha, force: false }),
    });
    if (!updateRefRes.ok) {
      throw classifyGitHubWriteError(updateRefRes.status, updateRefRes.message, config, hasWorkflowFile);
    }
    return {
      mode: 'direct',
      repository: `${params.owner}/${params.repo}`,
      branch: params.defaultBranch,
      commitSha: newCommitSha,
      commitUrl,
      prUrl: null,
      prNumber: null,
      profileUrl,
      updatedPaths: params.files.map((f) => f.path),
    };
  }

  // 4b. Pull Request fallback when direct commits are blocked by branch rules
  const prBranch = `gitcity/profile-readme-${Date.now()}`;
  const createBranchRes = await githubFetch(`${repoApi}/git/refs`, {
    method: 'POST',
    accessToken,
    body: JSON.stringify({
      ref: `refs/heads/${prBranch}`,
      sha: newCommitSha,
    }),
  });
  if (!createBranchRes.ok) {
    throw classifyGitHubWriteError(createBranchRes.status, createBranchRes.message, config, hasWorkflowFile);
  }

  const prRes = await githubFetch(`${repoApi}/pulls`, {
    method: 'POST',
    accessToken,
    body: JSON.stringify({
      title: params.prTitle || 'Add interactive GitCity contribution embed to profile README',
      head: prBranch,
      base: params.defaultBranch,
      body:
        params.prBody ||
        'Adds or updates the GitCity animated contribution embed in `README.md` inside the `<!-- GITCITY:START -->` / `<!-- GITCITY:END -->` block.',
    }),
  });
  if (!prRes.ok) {
    throw classifyGitHubWriteError(prRes.status, prRes.message, config, hasWorkflowFile);
  }
  const prBody = (prRes.json ?? {}) as { html_url?: string; number?: number };

  return {
    mode: 'pull_request',
    repository: `${params.owner}/${params.repo}`,
    branch: prBranch,
    commitSha: newCommitSha,
    commitUrl,
    prUrl: prBody.html_url ?? null,
    prNumber: prBody.number ?? null,
    profileUrl,
    updatedPaths: params.files.map((f) => f.path),
  };
}
