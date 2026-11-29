export const PROFILE_AND_CALENDAR_QUERY = /* GraphQL */ `
  query GitCityProfileAndCalendar($login: String!, $from: DateTime, $to: DateTime) {
    rateLimit {
      remaining
      resetAt
    }
    user(login: $login) {
      login
      name
      avatarUrl
      bio
      company
      location
      websiteUrl
      url
      createdAt
      updatedAt
      followers {
        totalCount
      }
      following {
        totalCount
      }
      repositories(privacy: PUBLIC, ownerAffiliations: OWNER) {
        totalCount
      }
      contributionsCollection(from: $from, to: $to) {
        contributionYears
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalPullRequestReviewContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
              weekday
            }
          }
        }
      }
    }
  }
`;

export const REPOSITORIES_PAGE_QUERY = /* GraphQL */ `
  query GitCityRepositoriesPage($login: String!, $first: Int!, $after: String) {
    rateLimit {
      remaining
      resetAt
    }
    user(login: $login) {
      repositories(
        first: $first
        after: $after
        privacy: PUBLIC
        ownerAffiliations: OWNER
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          name
          nameWithOwner
          description
          url
          primaryLanguage {
            name
            color
          }
          languages(first: 6, orderBy: { field: SIZE, direction: DESC }) {
            totalSize
            edges {
              size
              node {
                name
                color
              }
            }
          }
          stargazerCount
          forkCount
          issues(states: OPEN) {
            totalCount
          }
          pullRequests(states: [OPEN, MERGED]) {
            totalCount
          }
          defaultBranchRef {
            target {
              ... on Commit {
                history(first: 0) {
                  totalCount
                }
              }
            }
          }
          diskUsage
          isArchived
          isFork
          repositoryTopics(first: 10) {
            nodes {
              topic {
                name
              }
            }
          }
          createdAt
          updatedAt
          pushedAt
        }
      }
    }
  }
`;
