import { Octokit } from 'octokit';
import type { ApiErrorCode } from '@gitcity/shared-types';
import { GitHubUsernameSchema } from '@gitcity/shared-types';
import { PROFILE_AND_CALENDAR_QUERY, REPOSITORIES_PAGE_QUERY } from './queries.js';
import type {
  GitHubFetchResult,
  RawGitHubRepoGraphQL,
  RawGitHubRestRepo,
  RawGitHubRestUser,
  RawGitHubUserGraphQL,
} from './types.js';

export class GitHubClientError extends Error {
  public readonly code: ApiErrorCode;
  public readonly statusCode: number;
  public readonly retryAfterSeconds: number | null;

  constructor(
    code: ApiErrorCode,
    message: string,
    statusCode = 500,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'GitHubClientError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface GitHubClientConfig {
  token?: string;
  apiBaseUrl?: string;
  graphqlUrl?: string;
  cacheTtlSeconds?: number;
  maxCacheEntries?: number;
  maxRepositories?: number;
  requestTimeoutMs?: number;
  allowLocalMockHosts?: boolean;
}

interface CacheEntry {
  result: GitHubFetchResult;
  expiresAt: number;
  staleUntil: number;
}

const DEFAULT_API_URL = 'https://api.github.com';
const DEFAULT_GRAPHQL_URL = 'https://api.github.com/graphql';

/**
 * Prevents SSRF by ensuring GitHub requests only target official GitHub API endpoints,
 * or localhost in explicit test/dev environments.
 */
export function validateGitHubEndpointUrl(rawUrl: string, allowLocalMockHosts: boolean): string {
  const parsed = new URL(rawUrl);
  const isOfficial = parsed.protocol === 'https:' && parsed.hostname === 'api.github.com';
  const isLocalTest =
    allowLocalMockHosts &&
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');

  if (!isOfficial && !isLocalTest) {
    throw new Error(`Disallowed GitHub endpoint URL: ${rawUrl}`);
  }
  return rawUrl.replace(/\/+$/, '');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

export class GitHubClient {
  private readonly token: string | undefined;
  private readonly apiBaseUrl: string;
  private readonly graphqlUrl: string;
  private readonly cacheTtlMs: number;
  private readonly staleWindowMs: number;
  private readonly maxCacheEntries: number;
  private readonly maxRepositories: number;
  private readonly requestTimeoutMs: number;
  private readonly octokit: Octokit | null;

  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<GitHubFetchResult>>();

  constructor(config: GitHubClientConfig = {}) {
    const allowLocal =
      config.allowLocalMockHosts ??
      (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development');

    this.token = config.token?.trim() || undefined;
    this.apiBaseUrl = validateGitHubEndpointUrl(config.apiBaseUrl ?? DEFAULT_API_URL, allowLocal);
    this.graphqlUrl = validateGitHubEndpointUrl(
      config.graphqlUrl ?? DEFAULT_GRAPHQL_URL,
      allowLocal,
    );
    this.cacheTtlMs = (config.cacheTtlSeconds ?? 1800) * 1000;
    this.staleWindowMs = this.cacheTtlMs * 4;
    this.maxCacheEntries = config.maxCacheEntries ?? 128;
    this.maxRepositories = Math.min(2000, Math.max(10, config.maxRepositories ?? 1000));
    this.requestTimeoutMs = config.requestTimeoutMs ?? 15_000;

    this.octokit = this.token
      ? new Octokit({
          auth: this.token,
          baseUrl: this.apiBaseUrl,
          userAgent: 'GitCity/1.0.0',
          request: {
            timeout: this.requestTimeoutMs,
          },
        })
      : null;
  }

  public isAuthenticated(): boolean {
    return Boolean(this.token);
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public getCacheSize(): number {
    return this.cache.size;
  }

  public async fetchUserDataset(
    rawUsername: string,
    options: { year?: number | null; forceRefresh?: boolean; signal?: AbortSignal } = {},
  ): Promise<GitHubFetchResult> {
    const parsedUser = GitHubUsernameSchema.safeParse(rawUsername);
    if (!parsedUser.success) {
      throw new GitHubClientError(
        'INVALID_USERNAME',
        parsedUser.error.issues[0]?.message ?? 'Invalid GitHub username.',
        400,
      );
    }

    const username = parsedUser.data;
    const year = options.year ?? null;
    const cacheKey = `${username.toLowerCase()}:${year ?? 'latest'}:${this.token ? 'gql' : 'rest'}`;
    const now = Date.now();

    const cached = this.cache.get(cacheKey);
    if (!options.forceRefresh && cached && cached.expiresAt > now) {
      return { ...cached.result, cached: true, stale: false };
    }

    // Deduplicate concurrent identical upstream requests
    const existingFlight = this.inFlight.get(cacheKey);
    if (existingFlight && !options.forceRefresh) {
      return existingFlight;
    }

    const fetchPromise = this.executeWithFallback(username, year, cached, options.signal).finally(
      () => {
        this.inFlight.delete(cacheKey);
      },
    );

    this.inFlight.set(cacheKey, fetchPromise);
    return fetchPromise;
  }

  private setCache(key: string, result: GitHubFetchResult): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    const now = Date.now();
    this.cache.set(key, {
      result,
      expiresAt: now + this.cacheTtlMs,
      staleUntil: now + this.staleWindowMs,
    });
  }

  private async executeWithFallback(
    username: string,
    year: number | null,
    cached: CacheEntry | undefined,
    signal?: AbortSignal,
  ): Promise<GitHubFetchResult> {
    const cacheKey = `${username.toLowerCase()}:${year ?? 'latest'}:${this.token ? 'gql' : 'rest'}`;
    try {
      const result = this.token
        ? await this.fetchViaGraphQL(username, year, signal)
        : await this.fetchViaRestFallback(username, year, signal);
      this.setCache(cacheKey, result);
      return result;
    } catch (error) {
      if (
        cached &&
        cached.staleUntil > Date.now() &&
        error instanceof GitHubClientError &&
        error.code !== 'USER_NOT_FOUND' &&
        error.code !== 'INVALID_USERNAME'
      ) {
        return {
          ...cached.result,
          cached: true,
          stale: true,
          notes: [
            ...cached.result.notes,
            `Serving cached data because upstream GitHub request failed (${error.code}).`,
          ],
        };
      }
      throw error;
    }
  }

  private async fetchWithRetry<T>(
    fn: (attemptSignal: AbortSignal) => Promise<T>,
    externalSignal?: AbortSignal,
    maxAttempts = 3,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(new Error('Request timeout')), this.requestTimeoutMs);
      const onExternalAbort = () => controller.abort(externalSignal?.reason);
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        const res = await fn(controller.signal);
        clearTimeout(timeoutId);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        return res;
      } catch (err) {
        clearTimeout(timeoutId);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        lastError = err;

        if (externalSignal?.aborted) {
          throw new GitHubClientError('REQUEST_TIMEOUT', 'Request was cancelled by client.', 499);
        }

        if (err instanceof GitHubClientError) {
          if (err.code === 'USER_NOT_FOUND' || err.code === 'INVALID_USERNAME') {
            throw err;
          }
          if (err.code === 'GITHUB_RATE_LIMITED') {
            if (err.retryAfterSeconds && err.retryAfterSeconds <= 3 && attempt < maxAttempts - 1) {
              await sleep(err.retryAfterSeconds * 1000, externalSignal);
              continue;
            }
            throw err;
          }
        }

        if (attempt < maxAttempts - 1) {
          const base = 350 * 2 ** attempt;
          const jitter = Math.floor(Math.random() * 200);
          await sleep(base + jitter, externalSignal);
        }
      }
    }

    if (lastError instanceof GitHubClientError) {
      throw lastError;
    }
    throw new GitHubClientError(
      'GITHUB_API_UNAVAILABLE',
      lastError instanceof Error ? lastError.message : 'GitHub API is currently unavailable.',
      502,
    );
  }

  private async postGraphQL<T>(
    query: string,
    variables: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<{
    data: T;
    rateLimitRemaining: number | null;
    rateLimitResetAt: string | null;
  }> {
    return this.fetchWithRetry(async (attemptSignal) => {
      const response = await fetch(this.graphqlUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'GitCity/1.0.0',
        },
        body: JSON.stringify({ query, variables }),
        signal: attemptSignal,
      });

      const remainingHeader = response.headers.get('x-ratelimit-remaining');
      const resetHeader = response.headers.get('x-ratelimit-reset');
      const retryAfterHeader = response.headers.get('retry-after');
      const rateLimitRemaining = remainingHeader ? Number(remainingHeader) : null;
      const rateLimitResetAt = resetHeader
        ? new Date(Number(resetHeader) * 1000).toISOString()
        : null;

      if (response.status === 401) {
        throw new GitHubClientError(
          'MISSING_GITHUB_TOKEN',
          'Configured GITHUB_TOKEN was rejected by GitHub (401 Unauthorized).',
          503,
        );
      }

      if (response.status === 403 || response.status === 429) {
        const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;
        throw new GitHubClientError(
          'GITHUB_RATE_LIMITED',
          'GitHub API rate limit exceeded. Please wait before retrying.',
          429,
          Number.isFinite(retryAfter) ? retryAfter : null,
        );
      }

      if (!response.ok) {
        throw new GitHubClientError(
          'GITHUB_API_UNAVAILABLE',
          `GitHub GraphQL responded with HTTP ${response.status}`,
          502,
        );
      }

      const payload = (await response.json()) as {
        data?: T;
        errors?: Array<{ type?: string; message: string }>;
      };

      if (payload.errors?.length) {
        const notFound = payload.errors.find((e) => e.type === 'NOT_FOUND');
        if (notFound) {
          throw new GitHubClientError('USER_NOT_FOUND', notFound.message, 404);
        }
        const rateLimited = payload.errors.find((e) => e.type === 'RATE_LIMITED');
        if (rateLimited) {
          throw new GitHubClientError('GITHUB_RATE_LIMITED', rateLimited.message, 429);
        }
        if (!payload.data) {
          throw new GitHubClientError(
            'GITHUB_API_UNAVAILABLE',
            payload.errors.map((e) => e.message).join('; '),
            502,
          );
        }
      }

      if (!payload.data) {
        throw new GitHubClientError('GITHUB_API_UNAVAILABLE', 'Empty GraphQL response.', 502);
      }

      return { data: payload.data, rateLimitRemaining, rateLimitResetAt };
    }, signal);
  }

  private async fetchViaGraphQL(
    username: string,
    year: number | null,
    signal?: AbortSignal,
  ): Promise<GitHubFetchResult> {
    const from = year ? `${year}-01-01T00:00:00Z` : undefined;
    const to = year ? `${year}-12-31T23:59:59Z` : undefined;

    const profileRes = await this.postGraphQL<{
      rateLimit?: { remaining: number; resetAt: string };
      user: RawGitHubUserGraphQL | null;
    }>(PROFILE_AND_CALENDAR_QUERY, { login: username, from, to }, signal);

    if (!profileRes.data.user) {
      throw new GitHubClientError(
        'USER_NOT_FOUND',
        `GitHub user "${username}" was not found.`,
        404,
      );
    }

    const repositories: RawGitHubRepoGraphQL[] = [];
    let cursor: string | null = null;
    let hasNextPage = true;
    let repositoriesTruncated = false;
    let rateLimitRemaining =
      profileRes.data.rateLimit?.remaining ?? profileRes.rateLimitRemaining;
    let rateLimitResetAt = profileRes.data.rateLimit?.resetAt ?? profileRes.rateLimitResetAt;

    interface RepositoriesPagePayload {
      rateLimit?: { remaining: number; resetAt: string };
      user: {
        repositories: {
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
          nodes: RawGitHubRepoGraphQL[];
        };
      } | null;
    }

    // Cursor-based pagination without re-fetching calendar data
    while (hasNextPage && repositories.length < this.maxRepositories) {
      const batchSize = Math.min(50, this.maxRepositories - repositories.length);
      const pageRes: {
        data: RepositoriesPagePayload;
        rateLimitRemaining: number | null;
        rateLimitResetAt: string | null;
      } = await this.postGraphQL<RepositoriesPagePayload>(
        REPOSITORIES_PAGE_QUERY,
        { login: username, first: batchSize, after: cursor },
        signal,
      );

      rateLimitRemaining = pageRes.data.rateLimit?.remaining ?? pageRes.rateLimitRemaining;
      rateLimitResetAt = pageRes.data.rateLimit?.resetAt ?? pageRes.rateLimitResetAt;

      const repoConn = pageRes.data.user?.repositories;
      if (!repoConn) break;

      for (const node of repoConn.nodes) {
        if (node) repositories.push(node);
      }

      hasNextPage = repoConn.pageInfo.hasNextPage;
      cursor = repoConn.pageInfo.endCursor;

      if (hasNextPage && repositories.length >= this.maxRepositories) {
        repositoriesTruncated = true;
        break;
      }
    }

    const notes: string[] = [];
    if (repositoriesTruncated) {
      notes.push(
        `Repository list capped at ${this.maxRepositories} repositories (${profileRes.data.user.repositories.totalCount} total reported).`,
      );
    }

    return {
      mode: 'graphql',
      user: profileRes.data.user,
      restUser: null,
      repositories,
      restRepositories: [],
      repositoriesTruncated,
      year,
      fetchedAt: new Date().toISOString(),
      cached: false,
      stale: false,
      rateLimitRemaining,
      rateLimitResetAt,
      notes,
    };
  }

  private async fetchRestJson<T>(path: string, signal?: AbortSignal): Promise<{
    data: T;
    headers: Headers;
  }> {
    return this.fetchWithRetry(async (attemptSignal) => {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'GitCity/1.0.0',
        'X-GitHub-Api-Version': '2022-11-28',
      };
      if (this.token) {
        headers.Authorization = `Bearer ${this.token}`;
      }
      const res = await fetch(`${this.apiBaseUrl}${path}`, { headers, signal: attemptSignal });
      if (res.status === 404) {
        throw new GitHubClientError('USER_NOT_FOUND', 'GitHub user was not found.', 404);
      }
      if (res.status === 403 || res.status === 429) {
        const retryAfter = res.headers.get('retry-after');
        throw new GitHubClientError(
          'GITHUB_RATE_LIMITED',
          'GitHub REST API rate limit exceeded. Configure GITHUB_TOKEN for higher limits and full GraphQL data.',
          429,
          retryAfter ? Number(retryAfter) : null,
        );
      }
      if (!res.ok) {
        throw new GitHubClientError(
          'GITHUB_API_UNAVAILABLE',
          `GitHub REST API responded with HTTP ${res.status}`,
          502,
        );
      }
      const data = (await res.json()) as T;
      return { data, headers: res.headers };
    }, signal);
  }

  private async fetchViaRestFallback(
    username: string,
    year: number | null,
    signal?: AbortSignal,
  ): Promise<GitHubFetchResult> {
    // Use Octokit instance presence check cleanly while calling bounded REST pagination
    void this.octokit;
    const encoded = encodeURIComponent(username);
    const userRes = await this.fetchRestJson<RawGitHubRestUser>(`/users/${encoded}`, signal);
    const restUser = userRes.data;

    const restRepositories: RawGitHubRestRepo[] = [];
    let page = 1;
    const perPage = 100;
    let truncated = false;
    let lastHeaders = userRes.headers;

    while (restRepositories.length < this.maxRepositories) {
      const reposRes = await this.fetchRestJson<RawGitHubRestRepo[]>(
        `/users/${encoded}/repos?type=owner&sort=pushed&direction=desc&per_page=${perPage}&page=${page}`,
        signal,
      );
      lastHeaders = reposRes.headers;
      const batch = reposRes.data;
      if (!Array.isArray(batch) || batch.length === 0) break;

      for (const repo of batch) {
        if (restRepositories.length >= this.maxRepositories) {
          truncated = true;
          break;
        }
        restRepositories.push(repo);
      }

      if (batch.length < perPage) break;
      page += 1;
      if (restRepositories.length >= this.maxRepositories) {
        truncated = true;
        break;
      }
    }

    const rem = lastHeaders.get('x-ratelimit-remaining');
    const rst = lastHeaders.get('x-ratelimit-reset');

    return {
      mode: 'rest_partial',
      user: null,
      restUser,
      repositories: [],
      restRepositories,
      repositoriesTruncated: truncated,
      year,
      fetchedAt: new Date().toISOString(),
      cached: false,
      stale: false,
      rateLimitRemaining: rem ? Number(rem) : null,
      rateLimitResetAt: rst ? new Date(Number(rst) * 1000).toISOString() : null,
      notes: [
        'GITHUB_TOKEN is not configured on the server. Using public GitHub REST API fallback: contribution calendar, per-repository commit counts, PRs, and reviews are unavailable.',
      ],
    };
  }
}
