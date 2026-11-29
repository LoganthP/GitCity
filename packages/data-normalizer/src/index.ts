import type { GitHubFetchResult } from '@gitcity/github-client';
import {
  NormalizedGitHubDatasetSchema,
  type ContributionCalendar,
  type ContributionDay,
  type DataCompleteness,
  type GitHubProfile,
  type NormalizedGitHubDataset,
  type RepositoryRecord,
} from '@gitcity/shared-types';

const LANGUAGE_COLOR_MAP: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  Rust: '#dea584',
  Go: '#00ADD8',
  Java: '#b07219',
  'C++': '#f34b7d',
  C: '#555555',
  HTML: '#e34c26',
  CSS: '#563d7c',
  SCSS: '#c6538c',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  Shell: '#89e051',
  Dockerfile: '#384d54',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Kotlin: '#A97BFF',
  Swift: '#F05138',
  Dart: '#00B4AB',
  Markdown: '#083fa1',
};

export function calculateContributionStreaks(days: ContributionDay[]): {
  longestStreak: number;
  currentStreak: number;
  activeDays: number;
} {
  if (days.length === 0) {
    return { longestStreak: 0, currentStreak: 0, activeDays: 0 };
  }

  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0;
  let running = 0;
  let activeDays = 0;

  for (const day of sorted) {
    if (day.contributionCount > 0) {
      running += 1;
      activeDays += 1;
      if (running > longest) longest = running;
    } else {
      running = 0;
    }
  }

  // Current streak counts backwards from the latest day (allowing today to be 0 if yesterday was active)
  let current = 0;
  let idx = sorted.length - 1;
  if (idx >= 0 && sorted[idx]!.contributionCount === 0) {
    idx -= 1;
  }
  while (idx >= 0 && sorted[idx]!.contributionCount > 0) {
    current += 1;
    idx -= 1;
  }

  return { longestStreak: longest, currentStreak: current, activeDays };
}

function buildLanguageBreakdown(repos: RepositoryRecord[]) {
  const map = new Map<
    string,
    { language: string; color: string; repoCount: number; stars: number }
  >();
  for (const repo of repos) {
    const lang = repo.primaryLanguage ?? 'Unspecified';
    const color =
      repo.primaryLanguageColor ?? LANGUAGE_COLOR_MAP[lang] ?? '#7A8F8B';
    const existing = map.get(lang);
    if (existing) {
      existing.repoCount += 1;
      existing.stars += repo.stargazerCount;
    } else {
      map.set(lang, {
        language: lang,
        color,
        repoCount: 1,
        stars: repo.stargazerCount,
      });
    }
  }
  const total = repos.length || 1;
  return Array.from(map.values())
    .sort((a, b) => b.repoCount - a.repoCount || b.stars - a.stars)
    .map((entry) => ({
      ...entry,
      percentage: Math.round((entry.repoCount / total) * 1000) / 10,
    }));
}

export function normalizeGitHubFetchResult(raw: GitHubFetchResult): NormalizedGitHubDataset {
  if (raw.mode === 'graphql' && raw.user) {
    const u = raw.user;
    const profile: GitHubProfile = {
      login: u.login,
      name: u.name,
      avatarUrl: u.avatarUrl,
      bio: u.bio,
      company: u.company,
      location: u.location,
      blog: u.websiteUrl,
      htmlUrl: u.url,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      followers: u.followers.totalCount,
      following: u.following.totalCount,
      publicReposCount: u.repositories.totalCount,
      contributionYears: u.contributionsCollection.contributionYears,
    };

    const repositories: RepositoryRecord[] = raw.repositories.map((r) => {
      const totalLangSize = r.languages.totalSize || 1;
      const languages = r.languages.edges.map((e) => ({
        name: e.node.name,
        color: e.node.color,
        sizeBytes: e.size,
        percentage: Math.round((e.size / totalLangSize) * 1000) / 10,
      }));
      const commitCount = r.defaultBranchRef?.target?.history?.totalCount ?? null;

      return {
        id: r.id,
        name: r.name,
        nameWithOwner: r.nameWithOwner,
        description: r.description,
        htmlUrl: r.url,
        primaryLanguage: r.primaryLanguage?.name ?? null,
        primaryLanguageColor: r.primaryLanguage?.color ?? null,
        languages,
        stargazerCount: r.stargazerCount,
        forkCount: r.forkCount,
        openIssuesCount: r.issues?.totalCount ?? null,
        pullRequestsCount: r.pullRequests?.totalCount ?? null,
        commitCount,
        commitCountScope: commitCount !== null ? 'default_branch_total' : 'unavailable',
        diskUsageKb: r.diskUsage ?? null,
        isArchived: r.isArchived,
        isFork: r.isFork,
        topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        pushedAt: r.pushedAt,
      };
    });

    const days: ContributionDay[] = [];
    const weeks = u.contributionsCollection.contributionCalendar.weeks;
    weeks.forEach((week, weekIndex) => {
      for (const day of week.contributionDays) {
        days.push({
          date: day.date,
          contributionCount: day.contributionCount,
          level: day.contributionLevel,
          weekday: day.weekday,
          weekIndex,
        });
      }
    });

    const streaks = calculateContributionStreaks(days);
    const calendar: ContributionCalendar = {
      year: raw.year,
      totalContributions: u.contributionsCollection.contributionCalendar.totalContributions,
      totalCommitContributions: u.contributionsCollection.totalCommitContributions,
      totalPullRequestContributions: u.contributionsCollection.totalPullRequestContributions,
      totalIssueContributions: u.contributionsCollection.totalIssueContributions,
      totalPullRequestReviewContributions:
        u.contributionsCollection.totalPullRequestReviewContributions,
      restrictedContributionsCount: u.contributionsCollection.restrictedContributionsCount,
      days,
      longestStreak: streaks.longestStreak,
      currentStreak: streaks.currentStreak,
      activeDays: streaks.activeDays,
      available: true,
    };

    const completeness: DataCompleteness = {
      profile: 'available',
      repositories: raw.repositoriesTruncated ? 'partial' : 'available',
      repositoryCommits: repositories.every((r) => r.commitCount !== null)
        ? 'available'
        : repositories.some((r) => r.commitCount !== null)
          ? 'partial'
          : 'unavailable',
      contributionCalendar: 'available',
      pullRequests: 'available',
      issues: 'available',
      reviews: 'available',
      historicalTimeline: 'reconstructed',
      notes: raw.notes,
    };

    const stars = repositories.reduce((s, r) => s + r.stargazerCount, 0);
    const forks = repositories.reduce((s, r) => s + r.forkCount, 0);

    return NormalizedGitHubDatasetSchema.parse({
      username: profile.login,
      isDemo: false,
      profile,
      repositories,
      repositoriesTruncated: raw.repositoriesTruncated,
      totalPublicRepositoriesReported: profile.publicReposCount,
      calendar,
      languageBreakdown: buildLanguageBreakdown(repositories),
      totals: {
        stars,
        forks,
        archivedCount: repositories.filter((r) => r.isArchived).length,
        forkedReposCount: repositories.filter((r) => r.isFork).length,
        recordedCommits: calendar.totalCommitContributions,
        pullRequests: calendar.totalPullRequestContributions,
        issues: calendar.totalIssueContributions,
        reviews: calendar.totalPullRequestReviewContributions,
      },
      dataSource: raw.cached ? 'cache' : 'github_graphql',
      fetchedAt: raw.fetchedAt,
      completeness,
    });
  }

  // REST partial mode (never fabricates calendar or commit counts)
  const ru = raw.restUser;
  if (!ru) {
    throw new Error('Cannot normalize empty GitHub fetch result.');
  }

  const createdYear = new Date(ru.created_at).getUTCFullYear();
  const nowYear = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = createdYear; y <= nowYear; y += 1) years.push(y);

  const profile: GitHubProfile = {
    login: ru.login,
    name: ru.name,
    avatarUrl: ru.avatar_url,
    bio: ru.bio,
    company: ru.company,
    location: ru.location,
    blog: ru.blog,
    htmlUrl: ru.html_url,
    createdAt: ru.created_at,
    updatedAt: ru.updated_at,
    followers: ru.followers,
    following: ru.following,
    publicReposCount: ru.public_repos,
    contributionYears: years,
  };

  const repositories: RepositoryRecord[] = raw.restRepositories.map((r) => ({
    id: r.node_id || String(r.id),
    name: r.name,
    nameWithOwner: r.full_name,
    description: r.description,
    htmlUrl: r.html_url,
    primaryLanguage: r.language,
    primaryLanguageColor: r.language ? (LANGUAGE_COLOR_MAP[r.language] ?? null) : null,
    languages: r.language
      ? [
          {
            name: r.language,
            color: LANGUAGE_COLOR_MAP[r.language] ?? null,
            sizeBytes: Math.max(1, r.size * 1024),
            percentage: 100,
          },
        ]
      : [],
    stargazerCount: r.stargazers_count,
    forkCount: r.forks_count,
    openIssuesCount: r.open_issues_count,
    pullRequestsCount: null,
    commitCount: null,
    commitCountScope: 'unavailable',
    diskUsageKb: r.size,
    isArchived: r.archived,
    isFork: r.fork,
    topics: r.topics ?? [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    pushedAt: r.pushed_at,
  }));

  const calendar: ContributionCalendar = {
    year: raw.year,
    totalContributions: null,
    totalCommitContributions: null,
    totalPullRequestContributions: null,
    totalIssueContributions: null,
    totalPullRequestReviewContributions: null,
    restrictedContributionsCount: null,
    days: [],
    longestStreak: 0,
    currentStreak: 0,
    activeDays: 0,
    available: false,
  };

  const stars = repositories.reduce((s, r) => s + r.stargazerCount, 0);
  const forks = repositories.reduce((s, r) => s + r.forkCount, 0);

  return NormalizedGitHubDatasetSchema.parse({
    username: profile.login,
    isDemo: false,
    profile,
    repositories,
    repositoriesTruncated: raw.repositoriesTruncated,
    totalPublicRepositoriesReported: profile.publicReposCount,
    calendar,
    languageBreakdown: buildLanguageBreakdown(repositories),
    totals: {
      stars,
      forks,
      archivedCount: repositories.filter((r) => r.isArchived).length,
      forkedReposCount: repositories.filter((r) => r.isFork).length,
      recordedCommits: null,
      pullRequests: null,
      issues: null,
      reviews: null,
    },
    dataSource: raw.cached ? 'cache' : 'github_rest_partial',
    fetchedAt: raw.fetchedAt,
    completeness: {
      profile: 'available',
      repositories: raw.repositoriesTruncated ? 'partial' : 'available',
      repositoryCommits: 'unavailable',
      contributionCalendar: 'unavailable',
      pullRequests: 'unavailable',
      issues: 'partial',
      reviews: 'unavailable',
      historicalTimeline: 'reconstructed',
      notes: raw.notes,
    },
  });
}

/**
 * Explicit demonstration dataset used ONLY in the labeled Demonstration Mode.
 * Never returned by live username lookups.
 */
export function createDemoDataset(): NormalizedGitHubDataset {
  const demoRepos: RepositoryRecord[] = [
    {
      id: 'demo-repo-1',
      name: 'gitcity-engine',
      nameWithOwner: 'demo-architect/gitcity-engine',
      description: 'Deterministic procedural city generation engine for GitHub contributions.',
      htmlUrl: 'https://github.com/octocat',
      primaryLanguage: 'TypeScript',
      primaryLanguageColor: '#3178c6',
      languages: [{ name: 'TypeScript', color: '#3178c6', sizeBytes: 120000, percentage: 100 }],
      stargazerCount: 420,
      forkCount: 56,
      openIssuesCount: 4,
      pullRequestsCount: 28,
      commitCount: 385,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 1420,
      isArchived: false,
      isFork: false,
      topics: ['procedural-generation', 'typescript'],
      createdAt: '2023-03-14T10:00:00Z',
      updatedAt: '2026-10-12T08:00:00Z',
      pushedAt: '2026-11-20T09:00:00Z',
    },
    {
      id: 'demo-repo-2',
      name: 'shader-skyline',
      nameWithOwner: 'demo-architect/shader-skyline',
      description: 'WebGL2 instanced geometry and atmospheric lighting experiments.',
      htmlUrl: 'https://github.com/octocat',
      primaryLanguage: 'Rust',
      primaryLanguageColor: '#dea584',
      languages: [{ name: 'Rust', color: '#dea584', sizeBytes: 98000, percentage: 100 }],
      stargazerCount: 195,
      forkCount: 19,
      openIssuesCount: 2,
      pullRequestsCount: 14,
      commitCount: 210,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 980,
      isArchived: false,
      isFork: false,
      topics: ['webgl', 'graphics'],
      createdAt: '2024-01-19T12:00:00Z',
      updatedAt: '2026-11-18T11:00:00Z',
      pushedAt: '2026-11-25T16:00:00Z',
    },
    {
      id: 'demo-repo-3',
      name: 'telemetry-pipeline',
      nameWithOwner: 'demo-architect/telemetry-pipeline',
      description: 'Streaming metrics collector written in Go.',
      htmlUrl: 'https://github.com/octocat',
      primaryLanguage: 'Go',
      primaryLanguageColor: '#00ADD8',
      languages: [{ name: 'Go', color: '#00ADD8', sizeBytes: 64000, percentage: 100 }],
      stargazerCount: 88,
      forkCount: 11,
      openIssuesCount: 1,
      pullRequestsCount: 9,
      commitCount: 142,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 640,
      isArchived: false,
      isFork: false,
      topics: ['observability', 'golang'],
      createdAt: '2024-06-05T15:00:00Z',
      updatedAt: '2026-09-21T10:00:00Z',
      pushedAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'demo-repo-4',
      name: 'ast-notebooks',
      nameWithOwner: 'demo-architect/ast-notebooks',
      description: 'Python scripts for analyzing static dependency graphs.',
      htmlUrl: 'https://github.com/octocat',
      primaryLanguage: 'Python',
      primaryLanguageColor: '#3572A5',
      languages: [{ name: 'Python', color: '#3572A5', sizeBytes: 51000, percentage: 100 }],
      stargazerCount: 64,
      forkCount: 8,
      openIssuesCount: 0,
      pullRequestsCount: 5,
      commitCount: 96,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 420,
      isArchived: false,
      isFork: false,
      topics: ['python', 'ast'],
      createdAt: '2024-11-02T09:00:00Z',
      updatedAt: '2026-08-15T14:00:00Z',
      pushedAt: '2026-10-15T14:00:00Z',
    },
    {
      id: 'demo-repo-5',
      name: 'kube-blueprints',
      nameWithOwner: 'demo-architect/kube-blueprints',
      description: 'Reusable container and Kubernetes manifests.',
      htmlUrl: 'https://github.com/octocat',
      primaryLanguage: 'Shell',
      primaryLanguageColor: '#89e051',
      languages: [{ name: 'Shell', color: '#89e051', sizeBytes: 22000, percentage: 100 }],
      stargazerCount: 31,
      forkCount: 7,
      openIssuesCount: 1,
      pullRequestsCount: 3,
      commitCount: 54,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 180,
      isArchived: false,
      isFork: false,
      topics: ['kubernetes', 'docker'],
      createdAt: '2025-02-11T09:00:00Z',
      updatedAt: '2026-07-04T12:00:00Z',
      pushedAt: '2026-07-04T12:00:00Z',
    },
    {
      id: 'demo-repo-6',
      name: 'legacy-canvas-v1',
      nameWithOwner: 'demo-architect/legacy-canvas-v1',
      description: 'Archived prototype for 2D isometric SVG skylines.',
      htmlUrl: 'https://github.com/octocat',
      primaryLanguage: 'JavaScript',
      primaryLanguageColor: '#f1e05a',
      languages: [{ name: 'JavaScript', color: '#f1e05a', sizeBytes: 34000, percentage: 100 }],
      stargazerCount: 18,
      forkCount: 3,
      openIssuesCount: 0,
      pullRequestsCount: 2,
      commitCount: 41,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 250,
      isArchived: true,
      isFork: false,
      topics: ['svg'],
      createdAt: '2022-09-10T09:00:00Z',
      updatedAt: '2024-02-01T12:00:00Z',
      pushedAt: '2024-02-01T12:00:00Z',
    },
  ];

  const days: ContributionDay[] = [];
  const start = new Date(Date.UTC(2026, 0, 4)); // Sunday
  for (let w = 0; w < 46; w += 1) {
    for (let d = 0; d < 7; d += 1) {
      const dt = new Date(start.getTime() + (w * 7 + d) * 86_400_000);
      const count = (w * 7 + d) % 5 === 0 ? 0 : ((w + d * 2) % 9) + 1;
      const level: ContributionDay['level'] =
        count === 0
          ? 'NONE'
          : count <= 2
            ? 'FIRST_QUARTILE'
            : count <= 4
              ? 'SECOND_QUARTILE'
              : count <= 7
                ? 'THIRD_QUARTILE'
                : 'FOURTH_QUARTILE';
      days.push({
        date: dt.toISOString().slice(0, 10),
        contributionCount: count,
        level,
        weekday: d,
        weekIndex: w,
      });
    }
  }
  const streaks = calculateContributionStreaks(days);

  return NormalizedGitHubDatasetSchema.parse({
    username: 'demo-architect',
    isDemo: true,
    profile: {
      login: 'demo-architect',
      name: 'Demo Architect (Sample City)',
      avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
      bio: 'Sample Demonstration Mode profile illustrating GitCity procedural mapping.',
      company: 'GitCity Open Source',
      location: 'Demonstration Sandbox',
      blog: null,
      htmlUrl: 'https://github.com/octocat',
      createdAt: '2022-09-01T00:00:00Z',
      updatedAt: '2026-11-28T00:00:00Z',
      followers: 128,
      following: 24,
      publicReposCount: demoRepos.length,
      contributionYears: [2022, 2023, 2024, 2025, 2026],
    },
    repositories: demoRepos,
    repositoriesTruncated: false,
    totalPublicRepositoriesReported: demoRepos.length,
    calendar: {
      year: 2026,
      totalContributions: days.reduce((a, b) => a + b.contributionCount, 0),
      totalCommitContributions: 928,
      totalPullRequestContributions: 61,
      totalIssueContributions: 18,
      totalPullRequestReviewContributions: 44,
      restrictedContributionsCount: 0,
      days,
      longestStreak: streaks.longestStreak,
      currentStreak: streaks.currentStreak,
      activeDays: streaks.activeDays,
      available: true,
    },
    languageBreakdown: buildLanguageBreakdown(demoRepos),
    totals: {
      stars: demoRepos.reduce((a, b) => a + b.stargazerCount, 0),
      forks: demoRepos.reduce((a, b) => a + b.forkCount, 0),
      archivedCount: 1,
      forkedReposCount: 0,
      recordedCommits: 928,
      pullRequests: 61,
      issues: 18,
      reviews: 44,
    },
    dataSource: 'demo',
    fetchedAt: '2026-11-28T12:00:00Z',
    completeness: {
      profile: 'available',
      repositories: 'available',
      repositoryCommits: 'available',
      contributionCalendar: 'available',
      pullRequests: 'available',
      issues: 'available',
      reviews: 'available',
      historicalTimeline: 'reconstructed',
      notes: ['Demonstration Mode sample dataset — enter any GitHub username to build a real city.'],
    },
  });
}
