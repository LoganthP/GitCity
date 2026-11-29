import { createHash, randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { evaluateAchievements } from '@gitcity/achievements';
import { buildTimeline, compareCities, generateCityModel } from '@gitcity/city-engine';
import { createDemoDataset, normalizeGitHubFetchResult } from '@gitcity/data-normalizer';
import { GitHubClient, GitHubClientError } from '@gitcity/github-client';
import {
  buildGitCityEmbed,
  buildScheduledWorkflowYaml,
  contributionSvgVariants,
  extractParkSpecFromDataset,
  renderCityToSvg,
  renderContributionParkToGif,
  renderContributionParkToSvg,
  renderContributionSkylineToGif,
  renderContributionSkylineToSvg,
  upsertGitCityReadmeBlock,
  validatePublicHttpsUrl,
  type ParkAnimationStyle,
  type ParkBackgroundStyle,
} from '@gitcity/renderer-svg';
import { renderContributionParkToPngNode } from '@gitcity/renderer-svg/png-node';
import {
  CityCustomizationSchema,
  GitHubUsernameSchema,
  type ApiErrorCode,
  type ApiMeta,
  type ApiResponse,
  type NormalizedGitHubDataset,
} from '@gitcity/shared-types';
import { hasTheme, listThemes } from '@gitcity/theme-sdk';
import { loadServerConfig, type ServerConfig } from './config.js';
import {
  GitHubAppError,
  buildGitHubAppInstallUrl,
  buildOAuthAuthorizeUrl,
  clearOAuthSessionCookie,
  exchangeOAuthCode,
  fetchAuthenticatedUser,
  inspectProfileRepository,
  isGitHubAppConfigured,
  publishFilesAtomically,
  readAndClearOAuthStateCookie,
  readOAuthSession,
  sanitizeReturnTo,
  writeOAuthSessionCookie,
  writeOAuthStateCookie,
  type AtomicPublishFile,
} from './github-app.js';
import {
  DisabledPersistenceStore,
  NeonCityPersistenceStore,
  type CityPersistenceStore,
} from './persistence.js';

export interface AppDependencies {
  config?: ServerConfig;
  githubClient?: GitHubClient;
  persistence?: CityPersistenceStore;
  logger?: (entry: Record<string, unknown>) => void;
}

const YearQuerySchema = z.coerce.number().int().min(2008).max(2035).optional();
const RefreshQuerySchema = z.enum(['true', 'false', '1', '0']).optional();
const SpacingQuerySchema = z.coerce.number().min(0.8).max(1.5).optional();
const ParkAnimationQuerySchema = z.enum(['wave', 'rise', 'pulse', 'chronological']).default('wave');
const ParkBackgroundQuerySchema = z.enum(['theme', 'dark', 'light', 'transparent', 'system']).default('theme');
const SkylineAnimationQuerySchema = z.enum(['wave', 'rise', 'pulse', 'chronological', 'none']).default('wave');
// Unknown themes fall back to 'auto' so a typo never breaks someone's README image.
const SkylineThemeQuerySchema = z
  .string()
  .default('auto')
  .transform((id) => (id === 'auto' || id === 'github' || id === 'github-dark' || hasTheme(id) ? id : 'auto'));
const ParkExportFormatSchema = z.enum(['svg', 'animated-svg', 'gif', 'png']).default('animated-svg');
const ExportLayoutQuerySchema = z.enum(['park', 'skyline']).default('park');

const ProfilePublishBodySchema = z.object({
  targetUsername: GitHubUsernameSchema,
  publicAppUrl: z.string().trim().min(1),
  format: z.enum(['repo-svg', 'repo-gif', 'live-svg']),
  layout: z.enum(['skyline', 'park']).default('skyline'),
  themeId: z.string().default('auto'),
  animation: z.enum(['wave', 'rise', 'pulse', 'chronological', 'none']).default('wave'),
  background: z.enum(['theme', 'dark', 'light', 'transparent', 'system']).default('system'),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  durationSec: z.number().min(3).max(20).optional(),
  width: z.number().int().min(480).max(1600).optional(),
  height: z.number().int().min(160).max(1000).optional(),
  showLabels: z.boolean().default(true),
  showStats: z.boolean().default(true),
  showBranding: z.boolean().default(true),
  year: z.number().int().min(2008).max(2035).nullable().default(null),
  includeWorkflow: z.boolean().default(false),
  commitMode: z.enum(['direct', 'pull_request']).default('direct'),
  actionRef: z.string().trim().max(120).optional(),
  useDemo: z.boolean().optional(),
});

const PublishCityBodySchema = z.object({
  username: GitHubUsernameSchema,
  title: z.string().trim().min(2).max(80),
  themeId: z.string().refine((id) => hasTheme(id), 'Unknown theme ID'),
  customization: CityCustomizationSchema,
});

const PatchCityBodySchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  themeId: z
    .string()
    .refine((id) => hasTheme(id), 'Unknown theme ID')
    .optional(),
  customization: CityCustomizationSchema.optional(),
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function computeEtag(content: string): string {
  return `"${createHash('sha1').update(content).digest('hex')}"`;
}

function buildMeta(
  requestId: string,
  partial: Partial<ApiMeta> & Pick<ApiMeta, 'dataSource'>,
): ApiMeta {
  return {
    requestId,
    dataSource: partial.dataSource,
    fetchedAt: partial.fetchedAt ?? new Date().toISOString(),
    cached: partial.cached ?? false,
    stale: partial.stale ?? false,
    completeness: partial.completeness,
    rateLimitRemaining: partial.rateLimitRemaining,
    rateLimitResetAt: partial.rateLimitResetAt,
  };
}

type AppEnv = { Variables: { requestId: string } };

function errorResponse(
  c: Context<AppEnv>,
  requestId: string,
  status: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown,
) {
  const body: ApiResponse<null> = {
    success: false,
    data: null,
    meta: buildMeta(requestId, { dataSource: 'server' }),
    error: { code, message, details },
  };
  return c.json(body, status as 400);
}

export function createApp(deps: AppDependencies = {}) {
  const config = deps.config ?? loadServerConfig();
  const githubClient =
    deps.githubClient ??
    new GitHubClient({
      token: config.githubToken,
      apiBaseUrl: config.githubApiUrl,
      graphqlUrl: config.githubGraphqlUrl,
      cacheTtlSeconds: config.cacheTtlSeconds,
      maxRepositories: config.maxRepositories,
    });

  const persistence: CityPersistenceStore =
    deps.persistence ??
    (config.databaseUrl ? new NeonCityPersistenceStore(config.databaseUrl) : new DisabledPersistenceStore());

  const log =
    deps.logger ??
    ((entry: Record<string, unknown>) => {
      if (config.nodeEnv !== 'test') {
        console.warn(JSON.stringify(entry));
      }
    });

  // In-memory sliding window rate limiter, manual refresh cooldown, and bounded binary export cache
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const refreshCooldowns = new Map<string, number>();
  const exportBinaryCache = new Map<string, { bytes: Uint8Array; expiresAt: number }>();

  const app = new Hono<AppEnv>();

  // Security headers + Request ID + Structured logging
  app.use('*', async (c, next) => {
    const requestId = randomUUID();
    c.set('requestId', requestId);
    const start = Date.now();

    c.header('X-Request-Id', requestId);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    await next();

    log({
      level: 'info',
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Date.now() - start,
    });
  });

  // Restricted CORS for /api/*
  app.use(
    '/api/*',
    cors({
      origin: (origin) => {
        if (!origin) return '';
        if (config.allowedOrigins.includes(origin)) return origin;
        return '';
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
      maxAge: 600,
    }),
  );

  // Per-IP rate limiting + request size check for /api/*
  app.use('/api/*', async (c, next) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();

    const contentLength = Number(c.req.header('content-length') ?? '0');
    if (contentLength > 262_144) {
      return errorResponse(c, requestId, 413, 'VALIDATION_ERROR', 'Request payload too large.');
    }

    const clientIp =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip') ||
      'local';

    const now = Date.now();
    const bucket = rateBuckets.get(clientIp);
    if (!bucket || bucket.resetAt <= now) {
      if (rateBuckets.size > 2000) rateBuckets.clear();
      rateBuckets.set(clientIp, { count: 1, resetAt: now + 60_000 });
    } else {
      bucket.count += 1;
      if (bucket.count > config.rateLimitRpm) {
        const retrySec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
        c.header('Retry-After', String(retrySec));
        return errorResponse(
          c,
          requestId,
          429,
          'RATE_LIMITED',
          'Too many API requests from this client. Please retry shortly.',
        );
      }
    }

    await next();
    return;
  });

  async function fetchNormalized(
    username: string,
    options: { year?: number | null; forceRefresh?: boolean; signal?: AbortSignal } = {},
  ): Promise<{
    dataset: NormalizedGitHubDataset;
    cached: boolean;
    stale: boolean;
    rateLimitRemaining: number | null;
    rateLimitResetAt: string | null;
  }> {
    const raw = await githubClient.fetchUserDataset(username, options);
    const dataset = normalizeGitHubFetchResult(raw);
    return {
      dataset,
      cached: raw.cached,
      stale: raw.stale,
      rateLimitRemaining: raw.rateLimitRemaining,
      rateLimitResetAt: raw.rateLimitResetAt,
    };
  }

  function isGitHubClientErrorShape(err: unknown): err is GitHubClientError {
    return (
      err instanceof GitHubClientError ||
      (err instanceof Error &&
        err.name === 'GitHubClientError' &&
        'code' in err &&
        'statusCode' in err)
    );
  }

  function handleRouteError(c: Context<AppEnv>, requestId: string, err: unknown) {
    if (err instanceof GitHubAppError) {
      return errorResponse(c, requestId, err.status, err.code, err.message, err.details);
    }
    if (isGitHubClientErrorShape(err)) {
      if (err.retryAfterSeconds) {
        c.header('Retry-After', String(err.retryAfterSeconds));
      }
      return errorResponse(c, requestId, err.statusCode, err.code, err.message);
    }
    log({
      level: 'error',
      requestId,
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    return errorResponse(c, requestId, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
  }

  function setPublicCacheHeaders(c: Context<AppEnv>, etagInput: string, ttlSeconds = config.cacheTtlSeconds) {
    const etag = computeEtag(etagInput);
    c.header('ETag', etag);
    c.header(
      'Cache-Control',
      `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 2}`,
    );
    return etag;
  }

  // Health endpoint — honestly reports HTTP 503 degraded when essential GitHub auth is missing
  app.get('/api/health', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const githubConfigured = githubClient.isAuthenticated();
    const dbEnabled = persistence.isEnabled();
    const dbReachable = dbEnabled ? await persistence.ping() : false;

    const status = githubConfigured ? 'healthy' : 'degraded';
    const httpStatus = githubConfigured ? 200 : 503;

    c.header('Cache-Control', 'no-store');
    return c.json(
      {
        success: githubConfigured,
        data: {
          status,
          version: '1.0.0',
          github: {
            configured: githubConfigured,
            mode: githubConfigured ? 'graphql' : 'rest_partial_unconfigured',
          },
          database: {
            configured: dbEnabled,
            connected: dbReachable,
          },
          cache: {
            ttlSeconds: config.cacheTtlSeconds,
            entries: githubClient.getCacheSize(),
          },
          publicAppUrl: config.publicAppUrl ?? null,
        },
        meta: buildMeta(requestId, { dataSource: 'server' }),
      },
      httpStatus,
    );
  });

  // Explicit Demo Mode endpoint
  app.get('/api/v1/demo', (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const themeParam = c.req.query('theme') ?? config.defaultTheme;
    const themeId = hasTheme(themeParam) ? themeParam : config.defaultTheme;
    const dataset = createDemoDataset();
    const city = generateCityModel(dataset, { themeId });
    const achievements = evaluateAchievements(dataset);
    const timeline = buildTimeline(dataset, 2026);

    const payload: ApiResponse<{
      city: typeof city;
      achievements: typeof achievements;
      timeline: typeof timeline;
    }> = {
      success: true,
      data: { city, achievements, timeline },
      meta: buildMeta(requestId, {
        dataSource: 'demo',
        fetchedAt: dataset.fetchedAt,
        completeness: dataset.completeness,
      }),
    };
    return c.json(payload, 200);
  });

  app.get('/api/v1/themes', (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const themes = listThemes();
    const payload: ApiResponse<typeof themes> = {
      success: true,
      data: themes,
      meta: buildMeta(requestId, { dataSource: 'server' }),
    };
    const serialized = JSON.stringify(payload);
    setPublicCacheHeaders(c, serialized, 3600);
    return c.body(serialized, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  app.get('/api/v1/profile/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const parsedUser = GitHubUsernameSchema.safeParse(c.req.param('username'));
    if (!parsedUser.success) {
      return errorResponse(
        c,
        requestId,
        400,
        'INVALID_USERNAME',
        parsedUser.error.issues[0]?.message ?? 'Invalid GitHub username.',
      );
    }

    try {
      const res = await fetchNormalized(parsedUser.data, { signal: c.req.raw.signal });
      const payload: ApiResponse<typeof res.dataset.profile> = {
        success: true,
        data: res.dataset.profile,
        meta: buildMeta(requestId, {
          dataSource: res.dataset.dataSource,
          fetchedAt: res.dataset.fetchedAt,
          cached: res.cached,
          stale: res.stale,
          completeness: res.dataset.completeness,
          rateLimitRemaining: res.rateLimitRemaining,
          rateLimitResetAt: res.rateLimitResetAt,
        }),
      };
      return c.json(payload, 200);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/repositories/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const parsedUser = GitHubUsernameSchema.safeParse(c.req.param('username'));
    if (!parsedUser.success) {
      return errorResponse(c, requestId, 400, 'INVALID_USERNAME', 'Invalid GitHub username.');
    }

    try {
      const res = await fetchNormalized(parsedUser.data, { signal: c.req.raw.signal });
      const payload: ApiResponse<{
        repositories: typeof res.dataset.repositories;
        totalReported: number;
        truncated: boolean;
      }> = {
        success: true,
        data: {
          repositories: res.dataset.repositories,
          totalReported: res.dataset.totalPublicRepositoriesReported,
          truncated: res.dataset.repositoriesTruncated,
        },
        meta: buildMeta(requestId, {
          dataSource: res.dataset.dataSource,
          fetchedAt: res.dataset.fetchedAt,
          cached: res.cached,
          stale: res.stale,
          completeness: res.dataset.completeness,
          rateLimitRemaining: res.rateLimitRemaining,
          rateLimitResetAt: res.rateLimitResetAt,
        }),
      };
      return c.json(payload, 200);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/contributions/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const parsedUser = GitHubUsernameSchema.safeParse(c.req.param('username'));
    if (!parsedUser.success) {
      return errorResponse(c, requestId, 400, 'INVALID_USERNAME', 'Invalid GitHub username.');
    }
    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    if (!yearParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid year parameter.');
    }

    try {
      const res = await fetchNormalized(parsedUser.data, {
        year: yearParsed.data,
        signal: c.req.raw.signal,
      });
      const payload: ApiResponse<typeof res.dataset.calendar> = {
        success: true,
        data: res.dataset.calendar,
        meta: buildMeta(requestId, {
          dataSource: res.dataset.dataSource,
          fetchedAt: res.dataset.fetchedAt,
          cached: res.cached,
          stale: res.stale,
          completeness: res.dataset.completeness,
          rateLimitRemaining: res.rateLimitRemaining,
          rateLimitResetAt: res.rateLimitResetAt,
        }),
      };
      return c.json(payload, 200);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/city/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const parsedUser = GitHubUsernameSchema.safeParse(c.req.param('username'));
    if (!parsedUser.success) {
      return errorResponse(
        c,
        requestId,
        400,
        'INVALID_USERNAME',
        parsedUser.error.issues[0]?.message ?? 'Invalid GitHub username.',
      );
    }

    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    const refreshParsed = RefreshQuerySchema.safeParse(c.req.query('refresh'));
    const spacingParsed = SpacingQuerySchema.safeParse(c.req.query('spacing'));

    if (!yearParsed.success || !refreshParsed.success || !spacingParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid query parameters.');
    }

    const themeParam = c.req.query('theme') ?? config.defaultTheme;
    const themeId = hasTheme(themeParam) ? themeParam : config.defaultTheme;
    let forceRefresh = refreshParsed.data === 'true' || refreshParsed.data === '1';

    // Cooldown protection on manual cache bypass (30 seconds per user)
    if (forceRefresh) {
      const coolKey = parsedUser.data.toLowerCase();
      const lastRefresh = refreshCooldowns.get(coolKey) ?? 0;
      if (Date.now() - lastRefresh < 30_000) {
        forceRefresh = false;
      } else {
        refreshCooldowns.set(coolKey, Date.now());
      }
    }

    try {
      const res = await fetchNormalized(parsedUser.data, {
        year: yearParsed.data,
        forceRefresh,
        signal: c.req.raw.signal,
      });
      const city = generateCityModel(res.dataset, {
        themeId,
        districtSpacing: spacingParsed.data,
      });

      const payload: ApiResponse<typeof city> = {
        success: true,
        data: city,
        meta: buildMeta(requestId, {
          dataSource: res.dataset.dataSource,
          fetchedAt: res.dataset.fetchedAt,
          cached: res.cached,
          stale: res.stale,
          completeness: res.dataset.completeness,
          rateLimitRemaining: res.rateLimitRemaining,
          rateLimitResetAt: res.rateLimitResetAt,
        }),
      };

      const serialized = JSON.stringify(payload);
      if (!forceRefresh) {
        const etag = setPublicCacheHeaders(c, JSON.stringify({
          username: city.username,
          themeId: city.themeId,
          fetchedAt: city.fetchedAt,
          seed: city.seed,
          totalBuildings: city.stats.totalBuildings,
        }));
        if (c.req.header('if-none-match') === etag) {
          return c.body(null, 304);
        }
      } else {
        c.header('Cache-Control', 'no-store');
      }
      return c.body(serialized, 200, { 'Content-Type': 'application/json; charset=utf-8' });
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/timeline/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const parsedUser = GitHubUsernameSchema.safeParse(c.req.param('username'));
    if (!parsedUser.success) {
      return errorResponse(c, requestId, 400, 'INVALID_USERNAME', 'Invalid GitHub username.');
    }
    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    if (!yearParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid year parameter.');
    }

    try {
      const res = await fetchNormalized(parsedUser.data, {
        year: yearParsed.data,
        signal: c.req.raw.signal,
      });
      const timeline = buildTimeline(res.dataset, yearParsed.data ?? null);
      const payload: ApiResponse<typeof timeline> = {
        success: true,
        data: timeline,
        meta: buildMeta(requestId, {
          dataSource: res.dataset.dataSource,
          fetchedAt: res.dataset.fetchedAt,
          cached: res.cached,
          stale: res.stale,
          completeness: res.dataset.completeness,
          rateLimitRemaining: res.rateLimitRemaining,
          rateLimitResetAt: res.rateLimitResetAt,
        }),
      };
      return c.json(payload, 200);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/achievements/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const parsedUser = GitHubUsernameSchema.safeParse(c.req.param('username'));
    if (!parsedUser.success) {
      return errorResponse(c, requestId, 400, 'INVALID_USERNAME', 'Invalid GitHub username.');
    }
    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    if (!yearParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid year parameter.');
    }

    try {
      const res = await fetchNormalized(parsedUser.data, {
        year: yearParsed.data,
        signal: c.req.raw.signal,
      });
      const achievements = evaluateAchievements(res.dataset);
      const payload: ApiResponse<typeof achievements> = {
        success: true,
        data: achievements,
        meta: buildMeta(requestId, {
          dataSource: res.dataset.dataSource,
          fetchedAt: res.dataset.fetchedAt,
          cached: res.cached,
          stale: res.stale,
          completeness: res.dataset.completeness,
          rateLimitRemaining: res.rateLimitRemaining,
          rateLimitResetAt: res.rateLimitResetAt,
        }),
      };
      return c.json(payload, 200);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/compare', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const leftParam = GitHubUsernameSchema.safeParse(c.req.query('left') ?? '');
    const rightParam = GitHubUsernameSchema.safeParse(c.req.query('right') ?? '');
    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));

    if (!leftParam.success || !rightParam.success || !yearParsed.success) {
      return errorResponse(
        c,
        requestId,
        400,
        'VALIDATION_ERROR',
        'Provide valid "left" and "right" GitHub usernames to compare.',
      );
    }

    const themeParam = c.req.query('theme') ?? config.defaultTheme;
    const themeId = hasTheme(themeParam) ? themeParam : config.defaultTheme;

    try {
      const [leftRes, rightRes] = await Promise.all([
        fetchNormalized(leftParam.data, { year: yearParsed.data, signal: c.req.raw.signal }),
        fetchNormalized(rightParam.data, { year: yearParsed.data, signal: c.req.raw.signal }),
      ]);

      const comparison = compareCities(leftRes.dataset, rightRes.dataset, {
        themeId,
        alignedYear: yearParsed.data ?? null,
      });

      const payload: ApiResponse<typeof comparison> = {
        success: true,
        data: comparison,
        meta: buildMeta(requestId, {
          dataSource: leftRes.dataset.dataSource,
          fetchedAt: new Date().toISOString(),
          cached: leftRes.cached && rightRes.cached,
          stale: leftRes.stale || rightRes.stale,
        }),
      };
      return c.json(payload, 200);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  // README & Embed SVG Endpoint
  app.get('/api/svg', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const isDemo = c.req.query('demo') === 'true';
    const rawUsername = c.req.query('username') ?? '';
    const themeParam = c.req.query('theme') ?? config.defaultTheme;
    const themeId = hasTheme(themeParam) ? themeParam : config.defaultTheme;
    const width = Math.min(2000, Math.max(320, Number(c.req.query('width') ?? 900) || 900));
    const height = Math.min(1400, Math.max(200, Number(c.req.query('height') ?? 480) || 480));
    const showStats = c.req.query('stats') !== 'false';
    const angleRaw = c.req.query('angle');
    const cameraAngle =
      angleRaw === 'front' || angleRaw === 'topdown' ? angleRaw : ('isometric' as const);
    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));

    if (!yearParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid year parameter.');
    }

    try {
      let dataset: NormalizedGitHubDataset;
      if (isDemo && rawUsername === 'demo-architect') {
        dataset = createDemoDataset();
      } else {
        const parsedUser = GitHubUsernameSchema.safeParse(rawUsername);
        if (!parsedUser.success) {
          return errorResponse(
            c,
            requestId,
            400,
            'INVALID_USERNAME',
            parsedUser.error.issues[0]?.message ?? 'Valid username query parameter is required.',
          );
        }
        const res = await fetchNormalized(parsedUser.data, {
          year: yearParsed.data,
          signal: c.req.raw.signal,
        });
        dataset = res.dataset;
      }

      const city = generateCityModel(dataset, { themeId });
      const svg = renderCityToSvg(city, {
        width,
        height,
        themeId,
        showStats,
        cameraAngle,
      });

      const etag = setPublicCacheHeaders(c, svg);
      c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline';");
      if (c.req.header('if-none-match') === etag) {
        return c.body(null, 304);
      }
      return c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/v1/config', (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    return c.json(
      {
        success: true,
        data: {
          version: '1.0.0',
          publicAppUrl: config.publicAppUrl ?? null,
          defaultTheme: config.defaultTheme,
          githubConfigured: githubClient.isAuthenticated(),
          githubAppConfigured: isGitHubAppConfigured(config),
          githubAppSlug: config.githubAppSlug ?? null,
        },
        meta: buildMeta(requestId, { dataSource: 'server' }),
      },
      200,
    );
  });

  async function resolveParkExportDataset(
    c: Context<AppEnv>, usernameInput: string, year?: number, requireCalendar = false,
  ) {
    if (c.req.query('demo') === 'true' || usernameInput === 'demo-architect') {
      return {
        dataset: createDemoDataset(),
        cached: false,
        stale: false,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }
    const calendarError = () => new GitHubClientError(
      'GITHUB_API_UNAVAILABLE',
      'Contribution calendar unavailable. Set GITHUB_TOKEN on the GitCity deployment and verify access to this profile.',
      503,
    );
    if (requireCalendar && !config.githubToken) throw calendarError();
    const result = await fetchNormalized(usernameInput, { year, signal: c.req.raw.signal });
    if (requireCalendar && !result.dataset.calendar.available) throw calendarError();
    return result;
  }

  app.get('/api/v1/contribution-park/:username', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const rawUser = c.req.param('username');
    const isDemo = rawUser === 'demo-architect' || c.req.query('demo') === 'true';
    const parsedUser = isDemo
      ? { success: true as const, data: 'demo-architect' }
      : GitHubUsernameSchema.safeParse(rawUser);
    if (!parsedUser.success) {
      return errorResponse(c, requestId, 400, 'INVALID_USERNAME', 'Invalid GitHub username.');
    }
    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    if (!yearParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid year parameter.');
    }

    try {
      const res = await resolveParkExportDataset(c, parsedUser.data, yearParsed.data);
      const spec = extractParkSpecFromDataset(res.dataset);
      return c.json(
        {
          success: true,
          data: {
            ...spec,
            contributionYears: res.dataset.profile.contributionYears,
            completeness: res.dataset.completeness,
          },
          meta: buildMeta(requestId, {
            dataSource: res.dataset.dataSource,
            fetchedAt: res.dataset.fetchedAt,
            cached: res.cached,
            stale: res.stale,
            completeness: res.dataset.completeness,
            rateLimitRemaining: res.rateLimitRemaining,
            rateLimitResetAt: res.rateLimitResetAt,
          }),
        },
        200,
      );
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  async function handleContributionParkExportRequest(
    c: Context<AppEnv>,
    forcedFormat?: 'svg' | 'animated-svg',
  ) {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const rawUsername = c.req.query('username') ?? '';
    const isDemo = c.req.query('demo') === 'true' || rawUsername === 'demo-architect';
    const parsedUser = isDemo
      ? { success: true as const, data: 'demo-architect' }
      : GitHubUsernameSchema.safeParse(rawUsername);

    if (!parsedUser.success) {
      return errorResponse(
        c,
        requestId,
        400,
        'INVALID_USERNAME',
        parsedUser.error.issues[0]?.message ?? 'Valid username query parameter is required.',
      );
    }

    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    const animParsed = ParkAnimationQuerySchema.safeParse(
      c.req.query('animation') ?? c.req.query('style') ?? 'wave',
    );
    const bgParsed = ParkBackgroundQuerySchema.safeParse(c.req.query('background') ?? 'theme');
    const formatParsed = ParkExportFormatSchema.safeParse(
      forcedFormat ?? c.req.query('format') ?? 'animated-svg',
    );
    const layoutParsed = ExportLayoutQuerySchema.safeParse(c.req.query('layout') ?? 'park');

    if (
      !yearParsed.success ||
      !animParsed.success ||
      !bgParsed.success ||
      !formatParsed.success ||
      !layoutParsed.success
    ) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid contribution park export parameters.');
    }

    const layout = layoutParsed.data;
    const themeParam = c.req.query('theme') ?? (layout === 'skyline' ? 'auto' : config.defaultTheme);
    const themeId =
      layout === 'skyline' && (themeParam === 'auto' || themeParam === 'github' || themeParam === 'github-dark')
        ? themeParam
        : hasTheme(themeParam)
          ? themeParam
          : config.defaultTheme;
    const width = Math.min(1600, Math.max(480, Number(c.req.query('width') ?? (layout === 'skyline' ? 900 : 960)) || 960));
    const defaultHeight = layout === 'skyline' ? 500 : 240;
    const height = Math.min(1000, Math.max(160, Number(c.req.query('height') ?? defaultHeight) || defaultHeight));
    const durationSec = Math.min(10, Math.max(3, Number(c.req.query('duration') ?? 5.5) || 5.5));
    const fps = Math.min(20, Math.max(8, Number(c.req.query('fps') ?? 12) || 12));
    const showLabels = c.req.query('labels') !== 'false';
    const showStats = c.req.query('stats') !== 'false';
    const showBranding = c.req.query('branding') !== 'false';
    const accentColor = c.req.query('color');
    const format = formatParsed.data;

    try {
      const res = await resolveParkExportDataset(
        c, parsedUser.data, yearParsed.data, c.req.query('require_calendar') === 'true',
      );
      const spec = extractParkSpecFromDataset(res.dataset);

      if (format === 'svg' || format === 'animated-svg') {
        const baseUrl = resolvePublicBaseUrl(c);
        const cityPath = `/city/${encodeURIComponent(spec.username)}${
          yearParsed.data ? `?year=${yearParsed.data}` : ''
        }`;
        const svg =
          layout === 'skyline'
            ? renderContributionSkylineToSvg(spec, {
                width,
                height,
                theme: themeId,
                animation: format === 'svg' ? 'none' : (animParsed.data as ParkAnimationStyle),
                durationSec,
                background: bgParsed.data as ParkBackgroundStyle,
                showLabels: c.req.query('labels') === 'true',
                showStats,
                showBranding,
                accentColor,
                linkUrl: baseUrl && c.req.query('link') !== 'false' ? `${baseUrl}${cityPath}` : null,
              })
            : renderContributionParkToSvg(spec, {
                width,
                height,
                themeId,
                animated: format === 'animated-svg',
                animationStyle: animParsed.data as ParkAnimationStyle,
                animationDurationSec: durationSec,
                background: bgParsed.data as ParkBackgroundStyle,
                showLabels,
                showStats,
                showBranding,
                accentColor,
              });
        const etag = setPublicCacheHeaders(c, svg);
        c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline';");
        c.header('X-GitCity-Data-Fetched-At', res.dataset.fetchedAt);
        if (c.req.header('if-none-match') === etag) {
          return c.body(null, 304);
        }
        return c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      }

      const binaryCacheKey = JSON.stringify([
        format,
        layout,
        parsedUser.data.toLowerCase(),
        yearParsed.data ?? 'latest',
        themeId,
        width,
        height,
        animParsed.data,
        bgParsed.data,
        accentColor ?? '',
        durationSec,
        fps,
        showLabels,
        showStats,
        showBranding,
        res.dataset.fetchedAt,
      ]);

      const cachedBinary = exportBinaryCache.get(binaryCacheKey);
      let bytes: Uint8Array;
      if (cachedBinary && cachedBinary.expiresAt > Date.now()) {
        bytes = cachedBinary.bytes;
      } else {
        if (format === 'gif') {
          const gif =
            layout === 'skyline'
              ? renderContributionSkylineToGif(spec, {
                  width,
                  height,
                  themeId,
                  animationStyle: animParsed.data as ParkAnimationStyle,
                  background: bgParsed.data as ParkBackgroundStyle,
                  accentColor,
                  durationSec,
                  fps,
                  showLabels,
                  showStats,
                  showBranding,
                })
              : renderContributionParkToGif(spec, {
                  width,
                  height,
                  themeId,
                  animationStyle: animParsed.data as ParkAnimationStyle,
                  background: bgParsed.data as ParkBackgroundStyle,
                  accentColor,
                  durationSec,
                  fps,
                  showLabels,
                  showStats,
                  showBranding,
                });
          bytes = gif.bytes;
        } else {
          bytes = await renderContributionParkToPngNode(spec, {
            width,
            height,
            themeId: hasTheme(themeId) ? themeId : config.defaultTheme,
            background: bgParsed.data as ParkBackgroundStyle,
          });
        }
        if (exportBinaryCache.size >= 40) {
          const firstKey = exportBinaryCache.keys().next().value;
          if (firstKey) exportBinaryCache.delete(firstKey);
        }
        exportBinaryCache.set(binaryCacheKey, {
          bytes,
          expiresAt: Date.now() + config.cacheTtlSeconds * 1000,
        });
      }

      const contentType = format === 'gif' ? 'image/gif' : 'image/png';
      const etag = setPublicCacheHeaders(
        c,
        `${binaryCacheKey}:${bytes.byteLength}`,
      );
      c.header(
        'Content-Disposition',
        `inline; filename="gitcity-park-${parsedUser.data}-${themeId}.${format}"`,
      );
      if (c.req.header('if-none-match') === etag) {
        return c.body(null, 304);
      }
      return c.body(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 200, {
        'Content-Type': contentType,
      });
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  }

  /**
   * Public base URL used for README click-through links. Prefers PUBLIC_APP_URL, otherwise
   * derives it from the incoming request (works behind Vercel / reverse proxies).
   */
  function resolvePublicBaseUrl(c: Context<AppEnv>): string | null {
    if (config.publicAppUrl) return config.publicAppUrl;
    const forwardedHost = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
    const host = forwardedHost || c.req.header('host');
    if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return null;
    const proto =
      c.req.header('x-forwarded-proto')?.split(',')[0]?.trim() ||
      (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto === 'http' ? 'http' : 'https'}://${host}`;
  }

  // Animated GitHub-style 3D contribution skyline card for profile READMEs
  app.get('/api/svg/skyline', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const rawUsername = c.req.query('username') ?? '';
    const isDemo = c.req.query('demo') === 'true' || rawUsername === 'demo-architect';
    const parsedUser = isDemo
      ? { success: true as const, data: 'demo-architect' }
      : GitHubUsernameSchema.safeParse(rawUsername);
    if (!parsedUser.success) {
      return errorResponse(
        c,
        requestId,
        400,
        'INVALID_USERNAME',
        parsedUser.error.issues[0]?.message ?? 'Valid username query parameter is required.',
      );
    }

    const yearParsed = YearQuerySchema.safeParse(c.req.query('year'));
    const animParsed = SkylineAnimationQuerySchema.safeParse(c.req.query('animation') ?? undefined);
    const themeParsed = SkylineThemeQuerySchema.safeParse(c.req.query('theme') ?? undefined);
    const bgParsed = ParkBackgroundQuerySchema.safeParse(c.req.query('background'));
    if (!yearParsed.success || !animParsed.success || !themeParsed.success || !bgParsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid skyline parameters.');
    }

    const width = Math.min(1600, Math.max(480, Number(c.req.query('width') ?? 900) || 900));
    const heightRaw = Number(c.req.query('height') ?? 0) || Math.round(width * 0.62);
    const height = Math.min(1000, Math.max(260, heightRaw));
    const durationSec = Math.min(20, Math.max(3, Number(c.req.query('duration') ?? 9) || 9));
    const showStats = c.req.query('stats') !== 'false';

    try {
      const res = await resolveParkExportDataset(
        c, parsedUser.data, yearParsed.data, c.req.query('require_calendar') === 'true',
      );
      const spec = extractParkSpecFromDataset(res.dataset);
      const base = resolvePublicBaseUrl(c);
      const cityPath = `/city/${encodeURIComponent(spec.username)}${
        yearParsed.data ? `?year=${yearParsed.data}` : ''
      }`;
      const svg = renderContributionSkylineToSvg(spec, {
        width,
        height,
        theme: themeParsed.data,
        animation: animParsed.data,
        durationSec,
        showStats,
        showLabels: c.req.query('labels') === 'true',
        showBranding: c.req.query('branding') !== 'false',
        background: bgParsed.data,
        accentColor: c.req.query('color'),
        linkUrl: base && c.req.query('link') !== 'false' ? `${base}${cityPath}` : null,
      });
      const etag = setPublicCacheHeaders(c, svg);
      c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline';");
      c.header('X-GitCity-Data-Fetched-At', res.dataset.fetchedAt);
      if (c.req.header('if-none-match') === etag) {
        return c.body(null, 304);
      }
      return c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.get('/api/svg/contribution-park', (c) => handleContributionParkExportRequest(c, 'svg'));
  app.get('/api/svg/contribution-park/animated', (c) =>
    handleContributionParkExportRequest(c, 'animated-svg'),
  );
  app.get('/api/export/contribution-park', (c) => handleContributionParkExportRequest(c));

  // GitHub App OAuth & Profile README Publishing Routes
  app.get('/api/auth/github/login', (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    if (!isGitHubAppConfigured(config)) {
      return errorResponse(
        c,
        requestId,
        503,
        'GITHUB_APP_NOT_CONFIGURED',
        'GitHub App credentials (GITHUB_APP_CLIENT_ID / GITHUB_APP_CLIENT_SECRET) are not configured on this server.',
      );
    }
    const state = randomUUID();
    const returnTo = sanitizeReturnTo(c.req.query('returnTo'));
    writeOAuthStateCookie(c, { state, returnTo, exp: Date.now() + 10 * 60_000 }, config);
    const base = resolvePublicBaseUrl(c) || `http://localhost:${config.port}`;
    const callbackUrl = `${base}/api/auth/github/callback`;
    const authorizeUrl = buildOAuthAuthorizeUrl(config, callbackUrl, state);
    return c.redirect(authorizeUrl, 302);
  });

  app.get('/api/auth/github/callback', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const stateCookie = readAndClearOAuthStateCookie(c, config);
    const returnTo = sanitizeReturnTo(stateCookie?.returnTo);
    const oauthError = c.req.query('error');
    if (oauthError) {
      const separator = returnTo.includes('?') ? '&' : '?';
      return c.redirect(`${returnTo}${separator}gh_error=${encodeURIComponent(oauthError)}`, 302);
    }

    const code = c.req.query('code')?.trim();
    const state = c.req.query('state')?.trim();
    if (!code || !state || !stateCookie || stateCookie.state !== state) {
      return errorResponse(
        c,
        requestId,
        400,
        'INVALID_OAUTH_STATE',
        'Invalid or expired GitHub OAuth state parameter. Restart the connection flow.',
      );
    }

    try {
      const base = resolvePublicBaseUrl(c) || `http://localhost:${config.port}`;
      const callbackUrl = `${base}/api/auth/github/callback`;
      const { accessToken } = await exchangeOAuthCode(config, code, callbackUrl);
      const user = await fetchAuthenticatedUser(config, accessToken);
      writeOAuthSessionCookie(
        c,
        { accessToken, user, exp: Date.now() + 8 * 60 * 60_000 },
        config,
      );
      const separator = returnTo.includes('?') ? '&' : '?';
      return c.redirect(`${returnTo}${separator}gh_connected=1`, 302);
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.post('/api/auth/github/logout', (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    clearOAuthSessionCookie(c, config);
    return c.json(
      {
        success: true,
        data: { loggedOut: true },
        meta: buildMeta(requestId, { dataSource: 'server' }),
      },
      200,
    );
  });

  app.get('/api/v1/github/profile-repo', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const configured = isGitHubAppConfigured(config);
    const installAppUrl = buildGitHubAppInstallUrl(config);
    const session = readOAuthSession(c, config);

    c.header('Cache-Control', 'no-store');
    if (!session) {
      return c.json(
        {
          success: true,
          data: {
            configured,
            connected: false,
            user: null,
            repository: null,
            installAppUrl,
          },
          meta: buildMeta(requestId, { dataSource: 'server' }),
        },
        200,
      );
    }

    try {
      const repository = await inspectProfileRepository(
        config,
        session.accessToken,
        session.user.login,
      );
      return c.json(
        {
          success: true,
          data: {
            configured,
            connected: true,
            user: session.user,
            repository,
            installAppUrl,
          },
          meta: buildMeta(requestId, { dataSource: 'server' }),
        },
        200,
      );
    } catch (err) {
      if (err instanceof GitHubAppError && err.code === 'UNAUTHORIZED') {
        clearOAuthSessionCookie(c, config);
      }
      return handleRouteError(c, requestId, err);
    }
  });

  function buildPublishPlan(
    body: z.infer<typeof ProfilePublishBodySchema>,
    existingReadme: string | null,
  ) {
    const normalizedPublicUrl = validatePublicHttpsUrl(body.publicAppUrl);
    if (!normalizedPublicUrl) {
      throw new GitHubAppError(
        'VALIDATION_ERROR',
        400,
        'Enter a publicly reachable HTTPS GitCity URL (localhost and plain HTTP are rejected).',
      );
    }

    const resolvedWidth = body.width ?? (body.layout === 'skyline' ? 900 : 960);
    const resolvedHeight =
      body.height ?? (body.layout === 'skyline' ? (body.format === 'repo-gif' ? 500 : 560) : 240);
    const resolvedAnim = (body.animation === 'none' ? 'wave' : body.animation) as ParkAnimationStyle;

    const embed = buildGitCityEmbed({
      username: body.targetUsername,
      isDemo: Boolean(body.useDemo),
      publicBaseUrl: normalizedPublicUrl,
      format: body.format,
      layout: body.layout,
      theme: body.themeId,
      animation: resolvedAnim,
      durationSec: body.durationSec ?? (body.layout === 'skyline' ? 9 : 6),
      background: body.background,
      width: resolvedWidth,
      height: resolvedHeight,
      labels: body.showLabels,
      stats: body.showStats,
      branding: body.showBranding,
      color: body.accentColor,
      year: body.year,
    });
    const readmeResult = upsertGitCityReadmeBlock(existingReadme, embed.markdown);

    const workflowEnabled = body.includeWorkflow && body.format !== 'live-svg';
    const workflowYaml = workflowEnabled
      ? buildScheduledWorkflowYaml({
          actionRef: body.actionRef || 'LoganthP/gitcity@main',
          username: body.targetUsername,
          format: body.format === 'repo-gif' ? 'repo-gif' : 'repo-svg',
          layout: body.layout,
          theme: body.themeId,
          animation: resolvedAnim,
          durationSec: body.durationSec ?? (body.layout === 'skyline' ? 9 : 6),
          background: body.background,
          width: resolvedWidth,
          height: resolvedHeight,
          labels: body.showLabels,
          stats: body.showStats,
          branding: body.showBranding,
          color: body.accentColor,
          year: body.year,
          isDemo: Boolean(body.useDemo),
        })
      : null;

    return {
      normalizedPublicUrl,
      embed,
      readmeResult,
      assetPaths: embed.assetPaths,
      workflowPath: workflowYaml ? '.github/workflows/gitcity.yml' : null,
      workflowYaml,
    };
  }

  app.post('/api/v1/github/publish/preview', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const session = readOAuthSession(c, config);
    if (!session) {
      return errorResponse(c, requestId, 401, 'UNAUTHORIZED', 'Connect your GitHub account first.');
    }
    const rawBody = await c.req.json().catch(() => null);
    const parsed = ProfilePublishBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid publish configuration.', parsed.error.issues);
    }

    try {
      const repo = await inspectProfileRepository(config, session.accessToken, session.user.login);
      if (!repo.exists) {
        return errorResponse(
          c,
          requestId,
          404,
          'PROFILE_REPO_MISSING',
          `Public profile repository ${repo.fullName} does not exist yet. Create ${repo.fullName} on GitHub or download the bundle below.`,
          { owner: repo.owner, repo: repo.repo, createRepoUrl: repo.createRepoUrl, profileUrl: repo.profileUrl },
        );
      }
      if (!repo.canPush) {
        return errorResponse(
          c,
          requestId,
          403,
          'INSUFFICIENT_PERMISSIONS',
          `GitHub App does not have write permission on ${repo.fullName}. Grant repository access and retry.`,
          { installAppUrl: repo.installAppUrl, profileUrl: repo.profileUrl },
        );
      }

      const plan = buildPublishPlan(parsed.data, repo.existingReadme);
      return c.json(
        {
          success: true,
          data: {
            repository: {
              fullName: repo.fullName,
              defaultBranch: repo.defaultBranch,
              isPrivate: repo.isPrivate,
              htmlUrl: repo.htmlUrl,
              profileUrl: repo.profileUrl,
              workflowExists: repo.workflowExists,
            },
            imageSrc: plan.embed.imageSrc,
            cityUrl: plan.embed.cityUrl,
            markdown: plan.embed.markdown,
            assetPaths: plan.assetPaths,
            workflowPath: plan.workflowPath,
            workflowYaml: plan.workflowYaml,
            readmeAction: plan.readmeResult.action,
            existingReadme: repo.existingReadme ?? '',
            updatedReadme: plan.readmeResult.nextReadme,
            filesToWrite: [
              ...plan.assetPaths,
              'README.md',
              ...(plan.workflowPath ? [plan.workflowPath] : []),
            ],
          },
          meta: buildMeta(requestId, { dataSource: 'server' }),
        },
        200,
      );
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  app.post('/api/v1/github/publish/commit', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    const session = readOAuthSession(c, config);
    if (!session) {
      return errorResponse(c, requestId, 401, 'UNAUTHORIZED', 'Connect your GitHub account first.');
    }
    const rawBody = await c.req.json().catch(() => null);
    const parsed = ProfilePublishBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid publish payload.', parsed.error.issues);
    }
    const body = parsed.data;

    try {
      const repo = await inspectProfileRepository(config, session.accessToken, session.user.login);
      if (!repo.exists) {
        return errorResponse(
          c,
          requestId,
          404,
          'PROFILE_REPO_MISSING',
          `Public profile repository ${repo.fullName} does not exist yet.`,
          { owner: repo.owner, repo: repo.repo, createRepoUrl: repo.createRepoUrl, profileUrl: repo.profileUrl },
        );
      }
      if (!repo.canPush) {
        return errorResponse(
          c,
          requestId,
          403,
          'INSUFFICIENT_PERMISSIONS',
          `GitHub App lacks write access to ${repo.fullName}.`,
          { installAppUrl: repo.installAppUrl, profileUrl: repo.profileUrl },
        );
      }

      const plan = buildPublishPlan(body, repo.existingReadme);
      const files: AtomicPublishFile[] = [];

      if (body.format !== 'live-svg') {
        const isDemo = Boolean(body.useDemo) || body.targetUsername === 'demo-architect';
        const datasetClient = githubClient.isAuthenticated()
          ? githubClient
          : new GitHubClient({
              token: session.accessToken,
              apiBaseUrl: config.githubApiUrl,
              graphqlUrl: config.githubGraphqlUrl,
              cacheTtlSeconds: config.cacheTtlSeconds,
              maxRepositories: config.maxRepositories,
              allowLocalMockHosts: Boolean(config.githubApiUrl || config.githubGraphqlUrl),
            });
        const dataset = isDemo
          ? createDemoDataset()
          : normalizeGitHubFetchResult(
              await datasetClient.fetchUserDataset(body.targetUsername, {
                year: body.year,
                signal: c.req.raw.signal,
              }),
            );
        if (!isDemo && !dataset.calendar.available) {
          throw new GitHubAppError(
            'GITHUB_API_UNAVAILABLE',
            503,
            'Contribution calendar unavailable. Verify GitHub authentication and access to this profile.',
          );
        }

        const spec = extractParkSpecFromDataset(dataset);
        const resolvedWidth =
          body.width ?? (body.layout === 'skyline' ? 900 : 960);
        const resolvedHeight =
          body.height ?? (body.layout === 'skyline' ? (body.format === 'repo-gif' ? 500 : 560) : 240);

        if (body.format === 'repo-svg') {
          const variants = contributionSvgVariants('assets/gitcity-contribution.svg');
          const themeId =
            body.layout === 'skyline' && (body.themeId === 'auto' || body.themeId === 'github' || body.themeId === 'github-dark')
              ? body.themeId
              : hasTheme(body.themeId)
                ? body.themeId
                : config.defaultTheme;
          for (const variant of variants) {
            const svg =
              body.layout === 'skyline'
                ? renderContributionSkylineToSvg(spec, {
                    width: resolvedWidth,
                    height: resolvedHeight,
                    theme: themeId,
                    animation: body.animation,
                    durationSec: body.durationSec,
                    background: variant.background,
                    accentColor: body.accentColor,
                    showLabels: body.showLabels,
                    showStats: body.showStats,
                    showBranding: body.showBranding,
                    linkUrl: plan.embed.cityUrl,
                  })
                : renderContributionParkToSvg(spec, {
                    width: resolvedWidth,
                    height: resolvedHeight,
                    themeId,
                    animated: body.animation !== 'none',
                    animationStyle: (body.animation === 'none' ? 'wave' : body.animation) as ParkAnimationStyle,
                    animationDurationSec: body.durationSec,
                    background: variant.background,
                    accentColor: body.accentColor,
                    showLabels: body.showLabels,
                    showStats: body.showStats,
                    showBranding: body.showBranding,
                  });
            files.push({ path: variant.path, content: svg });
          }
        } else if (body.format === 'repo-gif') {
          const themeId =
            body.layout === 'skyline' && (body.themeId === 'auto' || body.themeId === 'github' || body.themeId === 'github-dark')
              ? body.themeId
              : hasTheme(body.themeId)
                ? body.themeId
                : config.defaultTheme;
          const gifResult =
            body.layout === 'skyline'
              ? renderContributionSkylineToGif(spec, {
                  width: resolvedWidth,
                  height: resolvedHeight,
                  themeId,
                  animationStyle: (body.animation === 'none' ? 'wave' : body.animation) as ParkAnimationStyle,
                  background: body.background as ParkBackgroundStyle,
                  accentColor: body.accentColor,
                  durationSec: body.durationSec ?? 5.5,
                  fps: 12,
                  showLabels: body.showLabels,
                  showStats: body.showStats,
                  showBranding: body.showBranding,
                })
              : renderContributionParkToGif(spec, {
                  width: resolvedWidth,
                  height: resolvedHeight,
                  themeId,
                  animationStyle: (body.animation === 'none' ? 'wave' : body.animation) as ParkAnimationStyle,
                  background: body.background as ParkBackgroundStyle,
                  accentColor: body.accentColor,
                  durationSec: body.durationSec ?? 5.5,
                  fps: 12,
                  showLabels: body.showLabels,
                  showStats: body.showStats,
                  showBranding: body.showBranding,
                });
          files.push({ path: 'assets/gitcity-contribution.gif', content: gifResult.bytes });
        }
      }

      files.push({ path: 'README.md', content: plan.readmeResult.nextReadme });
      if (plan.workflowPath && plan.workflowYaml) {
        files.push({ path: plan.workflowPath, content: plan.workflowYaml });
      }

      const publishResult = await publishFilesAtomically(config, session.accessToken, {
        owner: repo.owner,
        repo: repo.repo,
        defaultBranch: repo.defaultBranch,
        commitMessage: `Update GitCity ${body.format === 'repo-gif' ? 'GIF' : body.format === 'live-svg' ? 'Live SVG' : 'SVG'} profile embed for @${body.targetUsername}`,
        files,
        mode: body.commitMode,
      });

      return c.json(
        {
          success: true,
          data: {
            ...publishResult,
            imageSrc: plan.embed.imageSrc,
            cityUrl: plan.embed.cityUrl,
            markdown: plan.embed.markdown,
            readmeAction: plan.readmeResult.action,
          },
          meta: buildMeta(requestId, { dataSource: 'server' }),
        },
        200,
      );
    } catch (err) {
      return handleRouteError(c, requestId, err);
    }
  });

  // Optional Neon PostgreSQL Persistence Endpoints
  app.post('/api/v1/cities', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    if (!persistence.isEnabled()) {
      return errorResponse(
        c,
        requestId,
        503,
        'DB_UNAVAILABLE',
        'Persistent city storage is not enabled (DATABASE_URL is not configured).',
      );
    }

    const rawBody = await c.req.json().catch(() => null);
    const parsed = PublishCityBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorResponse(
        c,
        requestId,
        400,
        'VALIDATION_ERROR',
        'Invalid city publication payload.',
        parsed.error.issues,
      );
    }

    const created = await persistence.create(parsed.data);
    return c.json(
      {
        success: true,
        data: created,
        meta: buildMeta(requestId, { dataSource: 'database' }),
      },
      201,
    );
  });

  app.get('/api/v1/cities/:id', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    if (!persistence.isEnabled()) {
      return errorResponse(c, requestId, 503, 'DB_UNAVAILABLE', 'Database storage is not enabled.');
    }
    const id = c.req.param('id');
    if (!UUID_REGEX.test(id)) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid city ID format.');
    }

    const record = await persistence.getById(id);
    if (!record) {
      return errorResponse(c, requestId, 404, 'NOT_FOUND', 'Published city not found.');
    }
    return c.json(
      {
        success: true,
        data: record,
        meta: buildMeta(requestId, { dataSource: 'database' }),
      },
      200,
    );
  });

  app.patch('/api/v1/cities/:id', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    if (!persistence.isEnabled()) {
      return errorResponse(c, requestId, 503, 'DB_UNAVAILABLE', 'Database storage is not enabled.');
    }
    const id = c.req.param('id');
    if (!UUID_REGEX.test(id)) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid city ID format.');
    }

    const auth = c.req.header('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return errorResponse(c, requestId, 401, 'UNAUTHORIZED', 'Bearer edit token is required.');
    }

    const rawBody = await c.req.json().catch(() => null);
    const parsed = PatchCityBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid update payload.');
    }

    const result = await persistence.update(id, token, parsed.data);
    if (result === 'not_found') {
      return errorResponse(c, requestId, 404, 'NOT_FOUND', 'Published city not found.');
    }
    if (result === 'unauthorized') {
      return errorResponse(c, requestId, 403, 'UNAUTHORIZED', 'Invalid edit token.');
    }
    return c.json(
      {
        success: true,
        data: result,
        meta: buildMeta(requestId, { dataSource: 'database' }),
      },
      200,
    );
  });

  app.delete('/api/v1/cities/:id', async (c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    if (!persistence.isEnabled()) {
      return errorResponse(c, requestId, 503, 'DB_UNAVAILABLE', 'Database storage is not enabled.');
    }
    const id = c.req.param('id');
    if (!UUID_REGEX.test(id)) {
      return errorResponse(c, requestId, 400, 'VALIDATION_ERROR', 'Invalid city ID format.');
    }

    const auth = c.req.header('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return errorResponse(c, requestId, 401, 'UNAUTHORIZED', 'Bearer edit token is required.');
    }

    const result = await persistence.remove(id, token);
    if (result === 'not_found') {
      return errorResponse(c, requestId, 404, 'NOT_FOUND', 'Published city not found.');
    }
    if (result === 'unauthorized') {
      return errorResponse(c, requestId, 403, 'UNAUTHORIZED', 'Invalid edit token.');
    }
    return c.json(
      {
        success: true,
        data: { deleted: true, id },
        meta: buildMeta(requestId, { dataSource: 'database' }),
      },
      200,
    );
  });

  app.notFound((c) => {
    const requestId = (c.get('requestId') as string) ?? randomUUID();
    return errorResponse(c, requestId, 404, 'NOT_FOUND', `Route ${c.req.path} not found.`);
  });

  return app;
}
