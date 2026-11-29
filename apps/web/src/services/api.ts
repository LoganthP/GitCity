import type {
  Achievement,
  ApiMeta,
  ApiResponse,
  CityComparison,
  CityCustomization,
  CityModel,
  TimelineResponse,
} from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';

export class ApiRequestError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    status: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function fetchApiJson<T>(url: string, signal?: AbortSignal): Promise<{
  data: T;
  meta: ApiMeta;
}> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });

  const payload = (await res.json().catch(() => null)) as ApiResponse<T> | null;
  if (!res.ok || !payload || !payload.success || payload.data === null) {
    const code = payload?.error?.code ?? 'INTERNAL_ERROR';
    const message =
      payload?.error?.message ?? `Request failed with HTTP ${res.status}.`;
    throw new ApiRequestError(code, message, res.status);
  }

  return { data: payload.data, meta: payload.meta };
}

export async function fetchDemoBundle(themeId: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ theme: themeId });
  return fetchApiJson<{
    city: CityModel;
    achievements: Achievement[];
    timeline: TimelineResponse;
  }>(`/api/v1/demo?${params.toString()}`, signal);
}

export async function fetchCity(
  username: string,
  options: {
    themeId: string;
    year?: number | null;
    refresh?: boolean;
    spacing?: number;
    signal?: AbortSignal;
  },
) {
  const params = new URLSearchParams({ theme: options.themeId });
  if (options.year) params.set('year', String(options.year));
  if (options.refresh) params.set('refresh', 'true');
  if (options.spacing) params.set('spacing', String(options.spacing));
  return fetchApiJson<CityModel>(
    `/api/v1/city/${encodeURIComponent(username)}?${params.toString()}`,
    options.signal,
  );
}

export async function fetchTimeline(
  username: string,
  year?: number | null,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (year) params.set('year', String(year));
  const qs = params.toString();
  return fetchApiJson<TimelineResponse>(
    `/api/v1/timeline/${encodeURIComponent(username)}${qs ? `?${qs}` : ''}`,
    signal,
  );
}

export async function fetchAchievements(
  username: string,
  year?: number | null,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (year) params.set('year', String(year));
  const qs = params.toString();
  return fetchApiJson<Achievement[]>(
    `/api/v1/achievements/${encodeURIComponent(username)}${qs ? `?${qs}` : ''}`,
    signal,
  );
}

export async function fetchComparison(
  left: string,
  right: string,
  options: { themeId: string; year?: number | null; signal?: AbortSignal },
) {
  const params = new URLSearchParams({ left, right, theme: options.themeId });
  if (options.year) params.set('year', String(options.year));
  return fetchApiJson<CityComparison>(`/api/v1/compare?${params.toString()}`, options.signal);
}

export async function fetchThemes(signal?: AbortSignal) {
  return fetchApiJson<ThemeManifest[]>('/api/v1/themes', signal);
}

export async function fetchServerConfig(signal?: AbortSignal) {
  return fetchApiJson<{
    version: string;
    publicAppUrl: string | null;
    defaultTheme: string;
    githubConfigured: boolean;
    githubAppConfigured: boolean;
    githubAppSlug: string | null;
  }>('/api/v1/config', signal);
}

export interface GitHubProfileRepoStatus {
  configured: boolean;
  connected: boolean;
  user: {
    login: string;
    name: string | null;
    avatarUrl: string;
    htmlUrl: string;
  } | null;
  repository: {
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
    workflowExists: boolean;
  } | null;
  installAppUrl: string | null;
}

export interface ProfilePublishPayload {
  targetUsername: string;
  publicAppUrl: string;
  format: 'repo-svg' | 'repo-gif' | 'live-svg';
  layout: 'skyline' | 'park';
  themeId: string;
  animation: 'wave' | 'rise' | 'pulse' | 'chronological' | 'none';
  background: 'theme' | 'dark' | 'light' | 'transparent' | 'system';
  accentColor?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  showLabels: boolean;
  showStats: boolean;
  showBranding: boolean;
  year: number | null;
  includeWorkflow: boolean;
  commitMode?: 'direct' | 'pull_request';
  actionRef?: string;
  useDemo?: boolean;
}

export interface GitHubPublishPreview {
  repository: {
    fullName: string;
    defaultBranch: string;
    isPrivate: boolean;
    htmlUrl: string;
    profileUrl: string;
    workflowExists: boolean;
  };
  imageSrc: string;
  cityUrl: string;
  markdown: string;
  assetPaths: string[];
  workflowPath: string | null;
  workflowYaml: string | null;
  readmeAction: 'inserted' | 'updated';
  existingReadme: string;
  updatedReadme: string;
  filesToWrite: string[];
}

export interface GitHubPublishCommitResult {
  mode: 'direct' | 'pull_request';
  repository: string;
  branch: string;
  commitSha: string;
  commitUrl: string;
  prUrl: string | null;
  prNumber: number | null;
  profileUrl: string;
  updatedPaths: string[];
  imageSrc: string;
  cityUrl: string;
  markdown: string;
  readmeAction: 'inserted' | 'updated';
}

async function fetchAuthJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const payload = (await res.json().catch(() => null)) as ApiResponse<T> | null;
  if (!res.ok || !payload?.success || payload.data === null) {
    throw new ApiRequestError(
      payload?.error?.code ?? 'INTERNAL_ERROR',
      payload?.error?.message ?? `Request failed with HTTP ${res.status}.`,
      res.status,
      (payload?.error?.details as Record<string, unknown> | undefined) ?? undefined,
    );
  }
  return payload.data;
}

export async function fetchGitHubProfileRepoStatus(signal?: AbortSignal) {
  return fetchAuthJson<GitHubProfileRepoStatus>('/api/v1/github/profile-repo', {
    method: 'GET',
    signal,
  });
}

export async function logoutGitHubProfile() {
  return fetchAuthJson<{ loggedOut: boolean }>('/api/auth/github/logout', {
    method: 'POST',
  });
}

export async function previewGitHubProfilePublish(payload: ProfilePublishPayload) {
  return fetchAuthJson<GitHubPublishPreview>('/api/v1/github/publish/preview', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function commitGitHubProfilePublish(payload: ProfilePublishPayload) {
  return fetchAuthJson<GitHubPublishCommitResult>('/api/v1/github/publish/commit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchHealthStatus(signal?: AbortSignal) {
  const res = await fetch('/api/health', { signal });
  return res.json() as Promise<
    ApiResponse<{
      status: 'healthy' | 'degraded';
      github: { configured: boolean; mode: string };
      database: { configured: boolean; connected: boolean };
    }>
  >;
}

export async function publishCustomCity(input: {
  username: string;
  title: string;
  themeId: string;
  customization: CityCustomization;
}) {
  const res = await fetch('/api/v1/cities', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = (await res.json().catch(() => null)) as ApiResponse<{
    record: { id: string; username: string; title: string };
    editToken: string;
  }> | null;

  if (!res.ok || !payload?.success || !payload.data) {
    throw new ApiRequestError(
      payload?.error?.code ?? 'DB_UNAVAILABLE',
      payload?.error?.message ?? 'Unable to publish city.',
      res.status,
    );
  }
  return payload.data;
}
