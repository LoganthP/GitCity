import type { Achievement, NormalizedGitHubDataset } from '@gitcity/shared-types';

interface AchievementRule {
  id: string;
  title: string;
  description: string;
  category: Achievement['category'];
  unlockCondition: string;
  measurementPeriod: string;
  targetValue: number;
  landmarkKind: Achievement['landmarkKind'];
  evaluate: (dataset: NormalizedGitHubDataset) => {
    currentValue: number | null;
    sourceNote: string;
  };
}

const RULES: AchievementRule[] = [
  {
    id: 'first-foundation',
    title: 'First Foundation',
    description: 'Established the first public repository in your GitCity skyline.',
    category: 'repositories',
    unlockCondition: 'At least 1 public repository',
    measurementPeriod: 'Account lifetime (public repositories)',
    targetValue: 1,
    landmarkKind: 'pavilion',
    evaluate: (d) => ({
      currentValue: d.totalPublicRepositoriesReported,
      sourceNote: 'GitCity milestone measured from public repository count.',
    }),
  },
  {
    id: 'small-town',
    title: 'Small Town',
    description: 'Expanded your territory to 10 public repositories.',
    category: 'repositories',
    unlockCondition: 'At least 10 public repositories',
    measurementPeriod: 'Account lifetime (public repositories)',
    targetValue: 10,
    landmarkKind: 'arch',
    evaluate: (d) => ({
      currentValue: d.totalPublicRepositoriesReported,
      sourceNote: 'GitCity milestone measured from public repository count.',
    }),
  },
  {
    id: 'metropolitan',
    title: 'Metropolitan Developer',
    description: 'Grew a thriving urban grid of 50 public repositories.',
    category: 'repositories',
    unlockCondition: 'At least 50 public repositories',
    measurementPeriod: 'Account lifetime (public repositories)',
    targetValue: 50,
    landmarkKind: 'spire',
    evaluate: (d) => ({
      currentValue: d.totalPublicRepositoriesReported,
      sourceNote: 'GitCity milestone measured from public repository count.',
    }),
  },
  {
    id: 'megacity',
    title: 'Megacity Architect',
    description: 'Constructed an expansive metropolis spanning 100+ public repositories.',
    category: 'repositories',
    unlockCondition: 'At least 100 public repositories',
    measurementPeriod: 'Account lifetime (public repositories)',
    targetValue: 100,
    landmarkKind: 'nexus',
    evaluate: (d) => ({
      currentValue: d.totalPublicRepositoriesReported,
      sourceNote: 'GitCity milestone measured from public repository count.',
    }),
  },
  {
    id: 'code-marathon',
    title: 'Code Marathon',
    description: 'Sustained a 30-day consecutive contribution streak in the calendar park.',
    category: 'streaks',
    unlockCondition: 'Longest contribution streak of at least 30 days',
    measurementPeriod: 'Selected calendar window (last 12 months or selected year)',
    targetValue: 30,
    landmarkKind: 'obelisk',
    evaluate: (d) =>
      d.calendar.available
        ? {
            currentValue: d.calendar.longestStreak,
            sourceNote: 'GitCity milestone measured from retrieved GitHub contribution calendar.',
          }
        : {
            currentValue: null,
            sourceNote: 'Contribution calendar unavailable without GraphQL access.',
          },
  },
  {
    id: 'steady-gardener',
    title: 'Steady Gardener',
    description: 'Recorded public contributions on at least 180 days within the period.',
    category: 'streaks',
    unlockCondition: 'At least 180 active contribution days',
    measurementPeriod: 'Selected calendar window',
    targetValue: 180,
    landmarkKind: 'pavilion',
    evaluate: (d) =>
      d.calendar.available
        ? {
            currentValue: d.calendar.activeDays,
            sourceNote: 'GitCity milestone measured from active days in contribution calendar.',
          }
        : {
            currentValue: null,
            sourceNote: 'Contribution calendar unavailable without GraphQL access.',
          },
  },
  {
    id: 'polyglot',
    title: 'Polyglot Builder',
    description: 'Cultivated 5 or more distinct primary programming languages across public repos.',
    category: 'languages',
    unlockCondition: 'At least 5 primary programming languages detected',
    measurementPeriod: 'Fetched public repositories',
    targetValue: 5,
    landmarkKind: 'observatory',
    evaluate: (d) => ({
      currentValue: d.languageBreakdown.filter((l) => l.language !== 'Unspecified').length,
      sourceNote: 'GitCity milestone measured from repository primaryLanguage metadata.',
    }),
  },
  {
    id: 'rising-star',
    title: 'Rising Star',
    description: 'Earned 100 cumulative stars across public repositories.',
    category: 'community',
    unlockCondition: 'At least 100 total stars across fetched public repositories',
    measurementPeriod: 'Current public repository snapshot',
    targetValue: 100,
    landmarkKind: 'obelisk',
    evaluate: (d) => ({
      currentValue: d.totals.stars,
      sourceNote: 'GitCity milestone measured from current stargazer counts.',
    }),
  },
  {
    id: 'open-source-pioneer',
    title: 'Open Source Pioneer',
    description: 'Earned 1,000 cumulative stars across public repositories.',
    category: 'community',
    unlockCondition: 'At least 1,000 total stars across fetched public repositories',
    measurementPeriod: 'Current public repository snapshot',
    targetValue: 1000,
    landmarkKind: 'spire',
    evaluate: (d) => ({
      currentValue: d.totals.stars,
      sourceNote: 'GitCity milestone measured from current stargazer counts.',
    }),
  },
  {
    id: 'century-builder',
    title: 'Century Builder',
    description: 'Logged 100 recorded commits in the queried scope.',
    category: 'contributions',
    unlockCondition: 'At least 100 recorded commits',
    measurementPeriod: 'Selected calendar window or default-branch commit records',
    targetValue: 100,
    landmarkKind: 'arch',
    evaluate: (d) =>
      d.totals.recordedCommits !== null
        ? {
            currentValue: d.totals.recordedCommits,
            sourceNote: 'GitCity milestone measured from recorded commit contributions.',
          }
        : {
            currentValue: null,
            sourceNote: 'Commit counts unavailable in partial REST mode.',
          },
  },
  {
    id: 'millennium-architect',
    title: 'Millennium Architect',
    description: 'Logged 1,000 recorded commits in the queried scope.',
    category: 'contributions',
    unlockCondition: 'At least 1,000 recorded commits',
    measurementPeriod: 'Selected calendar window or default-branch commit records',
    targetValue: 1000,
    landmarkKind: 'nexus',
    evaluate: (d) =>
      d.totals.recordedCommits !== null
        ? {
            currentValue: d.totals.recordedCommits,
            sourceNote: 'GitCity milestone measured from recorded commit contributions.',
          }
        : {
            currentValue: null,
            sourceNote: 'Commit counts unavailable in partial REST mode.',
          },
  },
  {
    id: 'collaboration-master',
    title: 'Collaboration Master',
    description: 'Recorded 100 pull request contributions in the queried period.',
    category: 'contributions',
    unlockCondition: 'At least 100 recorded pull requests',
    measurementPeriod: 'Selected calendar window',
    targetValue: 100,
    landmarkKind: 'observatory',
    evaluate: (d) =>
      d.totals.pullRequests !== null
        ? {
            currentValue: d.totals.pullRequests,
            sourceNote: 'GitCity milestone measured from GraphQL pull request contributions.',
          }
        : {
            currentValue: null,
            sourceNote: 'Pull request statistics unavailable without GraphQL access.',
          },
  },
];

export function evaluateAchievements(dataset: NormalizedGitHubDataset): Achievement[] {
  return RULES.map((rule) => {
    const { currentValue, sourceNote } = rule.evaluate(dataset);
    const unlocked = currentValue !== null && currentValue >= rule.targetValue;
    const progressPercent =
      currentValue === null
        ? 0
        : Math.min(100, Math.round((currentValue / rule.targetValue) * 1000) / 10);

    return {
      id: rule.id,
      title: rule.title,
      description: rule.description,
      category: rule.category,
      unlockCondition: rule.unlockCondition,
      measurementPeriod: rule.measurementPeriod,
      unlocked,
      currentValue,
      targetValue: rule.targetValue,
      progressPercent,
      landmarkKind: rule.landmarkKind,
      sourceNote,
    };
  });
}
