import type {
  GitHubFetchResult,
  RawGitHubRepoGraphQL,
  RawGitHubUserGraphQL,
} from '@gitcity/github-client';

export function makeMockRepo(overrides: Partial<RawGitHubRepoGraphQL> = {}): RawGitHubRepoGraphQL {
  const id = overrides.id ?? 'R_kgDO1';
  const name = overrides.name ?? 'aurora-core';
  return {
    id,
    name,
    nameWithOwner: overrides.nameWithOwner ?? `testdev/${name}`,
    description:
      overrides.description === undefined
        ? 'High-throughput TypeScript library for procedural worlds.'
        : overrides.description,
    url: overrides.url ?? `https://github.com/testdev/${name}`,
    primaryLanguage:
      overrides.primaryLanguage === undefined
        ? { name: 'TypeScript', color: '#3178c6' }
        : overrides.primaryLanguage,
    languages: overrides.languages ?? {
      totalSize: 10000,
      edges: [{ size: 10000, node: { name: 'TypeScript', color: '#3178c6' } }],
    },
    stargazerCount: overrides.stargazerCount ?? 150,
    forkCount: overrides.forkCount ?? 22,
    issues: overrides.issues ?? { totalCount: 3 },
    pullRequests: overrides.pullRequests ?? { totalCount: 12 },
    defaultBranchRef:
      overrides.defaultBranchRef === undefined
        ? { target: { history: { totalCount: 240 } } }
        : overrides.defaultBranchRef,
    diskUsage: overrides.diskUsage ?? 1200,
    isArchived: overrides.isArchived ?? false,
    isFork: overrides.isFork ?? false,
    repositoryTopics: overrides.repositoryTopics ?? {
      nodes: [{ topic: { name: 'typescript' } }],
    },
    createdAt: overrides.createdAt ?? '2024-02-10T10:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-11-10T10:00:00Z',
    pushedAt: overrides.pushedAt ?? '2026-11-24T10:00:00Z',
  };
}

export function makeMockUser(
  login = 'testdev',
  overrides: Partial<RawGitHubUserGraphQL> = {},
): RawGitHubUserGraphQL {
  const weeks = Array.from({ length: 10 }).map((_, wIdx) => ({
    contributionDays: Array.from({ length: 7 }).map((__, dIdx) => {
      const date = new Date(Date.UTC(2026, 0, 4 + wIdx * 7 + dIdx)).toISOString().slice(0, 10);
      const count = wIdx < 5 ? 4 : dIdx % 2 === 0 ? 2 : 0;
      return {
        date,
        contributionCount: count,
        contributionLevel:
          count === 0
            ? ('NONE' as const)
            : count >= 4
              ? ('THIRD_QUARTILE' as const)
              : ('FIRST_QUARTILE' as const),
        weekday: dIdx,
      };
    }),
  }));

  return {
    login,
    name: overrides.name ?? 'Test Developer',
    avatarUrl: overrides.avatarUrl ?? 'https://avatars.githubusercontent.com/u/1?v=4',
    bio: overrides.bio ?? 'Building open-source developer tools.',
    company: overrides.company ?? 'Open Source',
    location: overrides.location ?? 'Earth',
    websiteUrl: overrides.websiteUrl ?? 'https://example.org',
    url: overrides.url ?? `https://github.com/${login}`,
    createdAt: overrides.createdAt ?? '2020-05-01T00:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-11-28T00:00:00Z',
    followers: overrides.followers ?? { totalCount: 84 },
    following: overrides.following ?? { totalCount: 19 },
    repositories: overrides.repositories ?? { totalCount: 5 },
    contributionsCollection: overrides.contributionsCollection ?? {
      contributionYears: [2024, 2025, 2026],
      totalCommitContributions: 420,
      totalPullRequestContributions: 38,
      totalIssueContributions: 14,
      totalPullRequestReviewContributions: 27,
      restrictedContributionsCount: 0,
      contributionCalendar: {
        totalContributions: 168,
        weeks,
      },
    },
  };
}

export function makeMockFetchResult(login = 'testdev'): GitHubFetchResult {
  const repos: RawGitHubRepoGraphQL[] = [
    makeMockRepo({ id: 'R_1', name: 'aurora-ts', primaryLanguage: { name: 'TypeScript', color: '#3178c6' }, stargazerCount: 240 }),
    makeMockRepo({ id: 'R_2', name: 'py-ml', primaryLanguage: { name: 'Python', color: '#3572A5' }, stargazerCount: 80 }),
    makeMockRepo({ id: 'R_3', name: 'cargo-core', primaryLanguage: { name: 'Rust', color: '#dea584' }, stargazerCount: 1200 }),
    makeMockRepo({ id: 'R_4', name: 'kube-ops', primaryLanguage: { name: 'Shell', color: '#89e051' }, stargazerCount: 15 }),
    makeMockRepo({ id: 'R_5', name: 'old-lib', primaryLanguage: { name: 'JavaScript', color: '#f1e05a' }, isArchived: true, stargazerCount: 5 }),
  ];

  return {
    mode: 'graphql',
    user: makeMockUser(login, { repositories: { totalCount: repos.length } }),
    restUser: null,
    repositories: repos,
    restRepositories: [],
    repositoriesTruncated: false,
    year: 2026,
    fetchedAt: '2026-11-28T12:00:00Z',
    cached: false,
    stale: false,
    rateLimitRemaining: 4990,
    rateLimitResetAt: '2026-11-28T13:00:00Z',
    notes: [],
  };
}
