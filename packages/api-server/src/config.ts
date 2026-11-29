import { z } from 'zod';

const EnvSchema = z.object({
  GITHUB_TOKEN: z.string().optional(),
  GITHUB_API_URL: z.string().url().optional(),
  GITHUB_GRAPHQL_URL: z.string().url().optional(),
  GITHUB_OAUTH_URL: z.string().url().optional(),
  GITHUB_WEB_URL: z.string().url().optional(),
  GITHUB_APP_CLIENT_ID: z.string().optional(),
  GITHUB_APP_CLIENT_SECRET: z.string().optional(),
  GITHUB_APP_SLUG: z.string().optional(),
  GITHUB_OAUTH_SESSION_SECRET: z.string().optional(),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(1800),
  MAX_REPOSITORIES: z.coerce.number().int().min(10).max(2000).default(1000),
  DEFAULT_THEME: z.string().default('emerald'),
  DATABASE_URL: z.string().optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PUBLIC_APP_URL: z.string().optional(),
  ALLOWED_ORIGINS: z.string().default('http://localhost:5173,http://localhost:8080,http://localhost:8088'),
  RATE_LIMIT_RPM: z.coerce.number().int().min(5).max(1000).default(60),
});

export interface ServerConfig {
  githubToken?: string;
  githubApiUrl?: string;
  githubGraphqlUrl?: string;
  githubOAuthUrl: string;
  githubWebUrl: string;
  githubAppClientId?: string;
  githubAppClientSecret?: string;
  githubAppSlug?: string;
  githubOAuthSessionSecret?: string;
  cacheTtlSeconds: number;
  maxRepositories: number;
  defaultTheme: string;
  databaseUrl?: string;
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  publicAppUrl?: string;
  allowedOrigins: string[];
  rateLimitRpm: number;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = EnvSchema.parse(env);
  const rawPublicUrl = parsed.PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  return {
    githubToken: parsed.GITHUB_TOKEN?.trim() || undefined,
    githubApiUrl: parsed.GITHUB_API_URL?.trim() || undefined,
    githubGraphqlUrl: parsed.GITHUB_GRAPHQL_URL?.trim() || undefined,
    githubOAuthUrl: parsed.GITHUB_OAUTH_URL?.trim().replace(/\/+$/, '') || 'https://github.com/login/oauth',
    githubWebUrl: parsed.GITHUB_WEB_URL?.trim().replace(/\/+$/, '') || 'https://github.com',
    githubAppClientId: parsed.GITHUB_APP_CLIENT_ID?.trim() || undefined,
    githubAppClientSecret: parsed.GITHUB_APP_CLIENT_SECRET?.trim() || undefined,
    githubAppSlug: parsed.GITHUB_APP_SLUG?.trim() || undefined,
    githubOAuthSessionSecret: parsed.GITHUB_OAUTH_SESSION_SECRET?.trim() || undefined,
    cacheTtlSeconds: parsed.CACHE_TTL_SECONDS,
    maxRepositories: parsed.MAX_REPOSITORIES,
    defaultTheme: parsed.DEFAULT_THEME,
    databaseUrl: parsed.DATABASE_URL?.trim() || undefined,
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    publicAppUrl: rawPublicUrl && /^https?:\/\//i.test(rawPublicUrl) ? rawPublicUrl : undefined,
    allowedOrigins: parsed.ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    rateLimitRpm: parsed.RATE_LIMIT_RPM,
  };
}
