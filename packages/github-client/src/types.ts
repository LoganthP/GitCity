export interface RawGitHubUserGraphQL {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  websiteUrl: string | null;
  url: string;
  createdAt: string;
  updatedAt: string | null;
  followers: { totalCount: number };
  following: { totalCount: number };
  repositories: { totalCount: number };
  contributionsCollection: {
    contributionYears: number[];
    totalCommitContributions: number;
    totalPullRequestContributions: number;
    totalIssueContributions: number;
    totalPullRequestReviewContributions: number;
    restrictedContributionsCount: number;
    contributionCalendar: {
      totalContributions: number;
      weeks: Array<{
        contributionDays: Array<{
          date: string;
          contributionCount: number;
          contributionLevel:
            | 'NONE'
            | 'FIRST_QUARTILE'
            | 'SECOND_QUARTILE'
            | 'THIRD_QUARTILE'
            | 'FOURTH_QUARTILE';
          weekday: number;
        }>;
      }>;
    };
  };
}

export interface RawGitHubRepoGraphQL {
  id: string;
  name: string;
  nameWithOwner: string;
  description: string | null;
  url: string;
  primaryLanguage: { name: string; color: string | null } | null;
  languages: {
    totalSize: number;
    edges: Array<{
      size: number;
      node: { name: string; color: string | null };
    }>;
  };
  stargazerCount: number;
  forkCount: number;
  issues: { totalCount: number };
  pullRequests: { totalCount: number };
  defaultBranchRef: {
    target: {
      history?: {
        totalCount: number;
      };
    } | null;
  } | null;
  diskUsage: number | null;
  isArchived: boolean;
  isFork: boolean;
  repositoryTopics: {
    nodes: Array<{ topic: { name: string } }>;
  };
  createdAt: string;
  updatedAt: string;
  pushedAt: string | null;
}

export interface RawGitHubRestUser {
  login: string;
  name: string | null;
  avatar_url: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  html_url: string;
  created_at: string;
  updated_at: string | null;
  followers: number;
  following: number;
  public_repos: number;
}

export interface RawGitHubRestRepo {
  id: number;
  node_id: string;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  size: number;
  archived: boolean;
  fork: boolean;
  topics?: string[];
  created_at: string;
  updated_at: string;
  pushed_at: string | null;
}

export interface GitHubFetchResult {
  mode: 'graphql' | 'rest_partial';
  user: RawGitHubUserGraphQL | null;
  restUser: RawGitHubRestUser | null;
  repositories: RawGitHubRepoGraphQL[];
  restRepositories: RawGitHubRestRepo[];
  repositoriesTruncated: boolean;
  year: number | null;
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
  notes: string[];
}
