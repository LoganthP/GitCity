import { z } from 'zod';

/**
 * Valid GitHub username regex: 1-39 alphanumeric chars or single hyphens,
 * cannot start or end with hyphen.
 */
export const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export const GitHubUsernameSchema = z
  .string()
  .trim()
  .min(1, 'GitHub username is required')
  .max(39, 'GitHub username cannot exceed 39 characters')
  .regex(
    GITHUB_USERNAME_REGEX,
    'Invalid GitHub username format. Use letters, numbers, or single internal hyphens.',
  );

export const DataAvailabilitySchema = z.enum(['available', 'partial', 'unavailable']);
export type DataAvailability = z.infer<typeof DataAvailabilitySchema>;

export const DataCompletenessSchema = z.object({
  profile: DataAvailabilitySchema,
  repositories: DataAvailabilitySchema,
  repositoryCommits: DataAvailabilitySchema,
  contributionCalendar: DataAvailabilitySchema,
  pullRequests: DataAvailabilitySchema,
  issues: DataAvailabilitySchema,
  reviews: DataAvailabilitySchema,
  historicalTimeline: z.enum(['reconstructed', 'snapshot', 'partial']),
  notes: z.array(z.string()),
});
export type DataCompleteness = z.infer<typeof DataCompletenessSchema>;

export const GitHubProfileSchema = z.object({
  login: z.string(),
  name: z.string().nullable(),
  avatarUrl: z.string().url(),
  bio: z.string().nullable(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  blog: z.string().nullable(),
  htmlUrl: z.string().url(),
  createdAt: z.string(),
  updatedAt: z.string().nullable(),
  followers: z.number().int().nonnegative(),
  following: z.number().int().nonnegative(),
  publicReposCount: z.number().int().nonnegative(),
  contributionYears: z.array(z.number().int()),
});
export type GitHubProfile = z.infer<typeof GitHubProfileSchema>;

export const LanguageSliceSchema = z.object({
  name: z.string(),
  color: z.string().nullable(),
  sizeBytes: z.number().nonnegative(),
  percentage: z.number().min(0).max(100),
});
export type LanguageSlice = z.infer<typeof LanguageSliceSchema>;

export const RepositoryRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameWithOwner: z.string(),
  description: z.string().nullable(),
  htmlUrl: z.string().url(),
  primaryLanguage: z.string().nullable(),
  primaryLanguageColor: z.string().nullable(),
  languages: z.array(LanguageSliceSchema),
  stargazerCount: z.number().int().nonnegative(),
  forkCount: z.number().int().nonnegative(),
  openIssuesCount: z.number().int().nonnegative().nullable(),
  pullRequestsCount: z.number().int().nonnegative().nullable(),
  /** Commit count strictly within the queried scope or default branch history when available; null when unavailable. */
  commitCount: z.number().int().nonnegative().nullable(),
  commitCountScope: z.enum(['default_branch_total', 'selected_period', 'unavailable']),
  diskUsageKb: z.number().int().nonnegative().nullable(),
  isArchived: z.boolean(),
  isFork: z.boolean(),
  topics: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  pushedAt: z.string().nullable(),
});
export type RepositoryRecord = z.infer<typeof RepositoryRecordSchema>;

export const ContributionDaySchema = z.object({
  date: z.string(),
  contributionCount: z.number().int().nonnegative(),
  level: z.enum(['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']),
  weekday: z.number().int().min(0).max(6),
  weekIndex: z.number().int().nonnegative(),
});
export type ContributionDay = z.infer<typeof ContributionDaySchema>;

export const ContributionCalendarSchema = z.object({
  year: z.number().int().nullable(),
  totalContributions: z.number().int().nonnegative().nullable(),
  totalCommitContributions: z.number().int().nonnegative().nullable(),
  totalPullRequestContributions: z.number().int().nonnegative().nullable(),
  totalIssueContributions: z.number().int().nonnegative().nullable(),
  totalPullRequestReviewContributions: z.number().int().nonnegative().nullable(),
  restrictedContributionsCount: z.number().int().nonnegative().nullable(),
  days: z.array(ContributionDaySchema),
  longestStreak: z.number().int().nonnegative(),
  currentStreak: z.number().int().nonnegative(),
  activeDays: z.number().int().nonnegative(),
  available: z.boolean(),
});
export type ContributionCalendar = z.infer<typeof ContributionCalendarSchema>;

export const NormalizedGitHubDatasetSchema = z.object({
  username: z.string(),
  isDemo: z.boolean().default(false),
  profile: GitHubProfileSchema,
  repositories: z.array(RepositoryRecordSchema),
  repositoriesTruncated: z.boolean(),
  totalPublicRepositoriesReported: z.number().int().nonnegative(),
  calendar: ContributionCalendarSchema,
  languageBreakdown: z.array(
    z.object({
      language: z.string(),
      color: z.string(),
      repoCount: z.number().int().nonnegative(),
      stars: z.number().int().nonnegative(),
      percentage: z.number().min(0).max(100),
    }),
  ),
  totals: z.object({
    stars: z.number().int().nonnegative(),
    forks: z.number().int().nonnegative(),
    archivedCount: z.number().int().nonnegative(),
    forkedReposCount: z.number().int().nonnegative(),
    recordedCommits: z.number().int().nonnegative().nullable(),
    pullRequests: z.number().int().nonnegative().nullable(),
    issues: z.number().int().nonnegative().nullable(),
    reviews: z.number().int().nonnegative().nullable(),
  }),
  dataSource: z.enum(['github_graphql', 'github_rest_partial', 'cache', 'demo']),
  fetchedAt: z.string(),
  completeness: DataCompletenessSchema,
});
export type NormalizedGitHubDataset = z.infer<typeof NormalizedGitHubDatasetSchema>;

export const DistrictIdSchema = z.enum([
  'typescript',
  'javascript',
  'python',
  'rust',
  'go',
  'java',
  'cpp',
  'web',
  'devops',
  'docs',
  'uncategorized',
]);
export type DistrictId = z.infer<typeof DistrictIdSchema>;

export const CityDistrictSchema = z.object({
  id: DistrictIdSchema,
  name: z.string(),
  description: z.string(),
  accentColor: z.string(),
  center: z.object({ x: z.number(), z: z.number() }),
  bounds: z.object({
    minX: z.number(),
    maxX: z.number(),
    minZ: z.number(),
    maxZ: z.number(),
  }),
  buildingCount: z.number().int().nonnegative(),
  representedReposCount: z.number().int().nonnegative(),
  totalStars: z.number().int().nonnegative(),
  signPosition: z.object({ x: z.number(), z: z.number() }),
});
export type CityDistrict = z.infer<typeof CityDistrictSchema>;

export const BuildingStyleVariantSchema = z.enum([
  'modern_tower',
  'stepped_campus',
  'industrial_loft',
  'pagoda_spire',
  'cyber_monolith',
  'voxel_block',
  'dome_habitat',
  'castle_keep',
  'coastal_villa',
  'alpine_chalet',
  'minimal_prism',
  'blueprint_wire',
]);
export type BuildingStyleVariant = z.infer<typeof BuildingStyleVariantSchema>;

export const BuildingArchetypeSchema = z.enum([
  'skyscraper',
  'office_tower',
  'apartment',
  'research_lab',
  'industrial_factory',
  'tech_campus',
  'data_center',
  'library',
  'community_center',
  'commercial',
  'monument',
  'futuristic_tower',
]);
export type BuildingArchetype = z.infer<typeof BuildingArchetypeSchema>;

export const DayNightPhaseSchema = z.enum([
  'auto',
  'sunrise',
  'daylight',
  'golden_hour',
  'sunset',
  'night',
  'blue_hour',
]);
export type DayNightPhase = z.infer<typeof DayNightPhaseSchema>;

export const CityBuildingSchema = z.object({
  id: z.string(),
  repoId: z.string(),
  name: z.string(),
  nameWithOwner: z.string(),
  description: z.string().nullable(),
  htmlUrl: z.string().url(),
  districtId: DistrictIdSchema,
  primaryLanguage: z.string().nullable(),
  color: z.string(),
  accentColor: z.string(),
  position: z.object({ x: z.number(), y: z.number(), z: z.number() }),
  footprint: z.object({ width: z.number(), depth: z.number() }),
  height: z.number().positive(),
  floors: z.number().int().positive(),
  styleVariant: BuildingStyleVariantSchema,
  archetype: BuildingArchetypeSchema.optional(),
  hasSolarPanels: z.boolean().optional(),
  hasRoofGarden: z.boolean().optional(),
  hasAntenna: z.boolean().optional(),
  isArchived: z.boolean(),
  isFork: z.boolean(),
  activityDataAvailable: z.boolean(),
  illuminationLevel: z.number().min(0).max(1),
  hasStarMonument: z.boolean(),
  starMonumentTier: z.number().int().min(0).max(3),
  satelliteCount: z.number().int().min(0).max(6),
  hasConstructionActivity: z.boolean(),
  hasInfrastructurePylon: z.boolean(),
  isAggregatedCluster: z.boolean().default(false),
  aggregatedRepoCount: z.number().int().positive().default(1),
  metrics: z.object({
    stars: z.number().int().nonnegative(),
    forks: z.number().int().nonnegative(),
    commitCount: z.number().int().nonnegative().nullable(),
    commitCountScope: z.enum(['default_branch_total', 'selected_period', 'unavailable']),
    pullRequestsCount: z.number().int().nonnegative().nullable(),
    openIssuesCount: z.number().int().nonnegative().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    pushedAt: z.string().nullable(),
    topics: z.array(z.string()),
  }),
});
export type CityBuilding = z.infer<typeof CityBuildingSchema>;

export const CalendarParkTileSchema = z.object({
  date: z.string(),
  count: z.number().int().nonnegative(),
  level: z.enum(['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']),
  weekIndex: z.number().int().nonnegative(),
  weekday: z.number().int().min(0).max(6),
  position: z.object({ x: z.number(), z: z.number() }),
  height: z.number().nonnegative(),
  hasMonument: z.boolean(),
  hasGarden: z.boolean(),
});
export type CalendarParkTile = z.infer<typeof CalendarParkTileSchema>;

export const EnergyTowerSchema = z.object({
  id: z.string(),
  label: z.string(),
  streakDays: z.number().int().nonnegative(),
  position: z.object({ x: z.number(), z: z.number() }),
  height: z.number().positive(),
  pulseIntensity: z.number().min(0).max(1),
});
export type EnergyTower = z.infer<typeof EnergyTowerSchema>;

export const CityRoadSegmentSchema = z.object({
  id: z.string(),
  x1: z.number(),
  z1: z.number(),
  x2: z.number(),
  z2: z.number(),
  width: z.number().positive(),
  kind: z.enum(['arterial', 'avenue', 'park_path']),
});
export type CityRoadSegment = z.infer<typeof CityRoadSegmentSchema>;

export const CityLandmarkSchema = z.object({
  id: z.string(),
  achievementId: z.string(),
  title: z.string(),
  position: z.object({ x: z.number(), z: z.number() }),
  kind: z.enum(['obelisk', 'arch', 'spire', 'pavilion', 'observatory', 'nexus']),
  unlocked: z.boolean(),
});
export type CityLandmark = z.infer<typeof CityLandmarkSchema>;

export const CityCustomizationSchema = z.object({
  themeId: z.string().default('emerald'),
  buildingStyleOverride: z.enum(['theme_default', 'modern', 'stepped', 'minimal', 'voxel']).default('theme_default'),
  timeOfDay: z.enum(['day', 'sunset', 'night', 'auto']).default('day'),
  weather: z.enum(['clear', 'rain', 'snow', 'petals', 'stars', 'theme_default']).default('theme_default'),
  showLabels: z.boolean().default(true),
  showRoads: z.boolean().default(true),
  showDecorations: z.boolean().default(true),
  showCalendarPark: z.boolean().default(true),
  animationIntensity: z.number().min(0).max(1).default(0.8),
  shadowQuality: z.enum(['off', 'low', 'medium', 'high']).default('medium'),
  groundColorOverride: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  skyColorOverride: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  roadColorOverride: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  districtSpacing: z.number().min(0.8).max(1.5).default(1.0),
  cameraPreset: z.enum(['isometric', 'perspective', 'topdown', 'cinematic']).default('isometric'),
});
export type CityCustomization = z.infer<typeof CityCustomizationSchema>;

export const CityModelSchema = z.object({
  engineVersion: z.string(),
  seed: z.string(),
  username: z.string(),
  isDemo: z.boolean().default(false),
  themeId: z.string(),
  foundationDate: z.string(),
  cityLevel: z.number().int().positive(),
  cityTitle: z.string(),
  bounds: z.object({
    minX: z.number(),
    maxX: z.number(),
    minZ: z.number(),
    maxZ: z.number(),
    width: z.number().positive(),
    depth: z.number().positive(),
  }),
  districts: z.array(CityDistrictSchema),
  buildings: z.array(CityBuildingSchema),
  roads: z.array(CityRoadSegmentSchema),
  calendarPark: z.object({
    origin: z.object({ x: z.number(), z: z.number() }),
    width: z.number().nonnegative(),
    depth: z.number().nonnegative(),
    available: z.boolean(),
    tiles: z.array(CalendarParkTileSchema),
  }),
  energyTowers: z.array(EnergyTowerSchema),
  landmarks: z.array(CityLandmarkSchema),
  stats: z.object({
    totalRepositories: z.number().int().nonnegative(),
    representedRepositories: z.number().int().nonnegative(),
    totalBuildings: z.number().int().nonnegative(),
    aggregatedClustersCount: z.number().int().nonnegative(),
    totalStars: z.number().int().nonnegative(),
    totalForks: z.number().int().nonnegative(),
    totalContributions: z.number().int().nonnegative().nullable(),
    totalCommits: z.number().int().nonnegative().nullable(),
    longestStreak: z.number().int().nonnegative(),
    currentStreak: z.number().int().nonnegative(),
    activeDays: z.number().int().nonnegative(),
    languagesCount: z.number().int().nonnegative(),
  }),
  profile: GitHubProfileSchema,
  languageBreakdown: NormalizedGitHubDatasetSchema.shape.languageBreakdown,
  completeness: DataCompletenessSchema,
  dataSource: NormalizedGitHubDatasetSchema.shape.dataSource,
  fetchedAt: z.string(),
});
export type CityModel = z.infer<typeof CityModelSchema>;

export const AchievementSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.enum(['repositories', 'contributions', 'community', 'languages', 'streaks']),
  unlockCondition: z.string(),
  measurementPeriod: z.string(),
  unlocked: z.boolean(),
  currentValue: z.number().nullable(),
  targetValue: z.number(),
  progressPercent: z.number().min(0).max(100),
  landmarkKind: CityLandmarkSchema.shape.kind,
  sourceNote: z.string(),
});
export type Achievement = z.infer<typeof AchievementSchema>;

export const TimelineFrameSchema = z.object({
  periodKey: z.string(),
  label: z.string(),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  cumulativeRepositories: z.number().int().nonnegative(),
  newRepositoriesInPeriod: z.array(z.string()),
  contributionsInPeriod: z.number().int().nonnegative().nullable(),
  cumulativeContributionsInYear: z.number().int().nonnegative().nullable(),
  milestones: z.array(z.string()),
});
export type TimelineFrame = z.infer<typeof TimelineFrameSchema>;

export const TimelineResponseSchema = z.object({
  username: z.string(),
  selectedYear: z.number().int().nullable(),
  availableYears: z.array(z.number().int()),
  frames: z.array(TimelineFrameSchema),
  completenessNote: z.string(),
  isReconstructed: z.boolean(),
});
export type TimelineResponse = z.infer<typeof TimelineResponseSchema>;

export const CityComparisonSchema = z.object({
  left: CityModelSchema,
  right: CityModelSchema,
  leftAchievements: z.array(AchievementSchema),
  rightAchievements: z.array(AchievementSchema),
  alignedYear: z.number().int().nullable(),
  metricDefinitions: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      leftValue: z.number().nullable(),
      rightValue: z.number().nullable(),
      note: z.string(),
    }),
  ),
  disclaimer: z.string(),
});
export type CityComparison = z.infer<typeof CityComparisonSchema>;

export const ApiErrorCodeSchema = z.enum([
  'INVALID_USERNAME',
  'USER_NOT_FOUND',
  'GITHUB_RATE_LIMITED',
  'GITHUB_API_UNAVAILABLE',
  'MISSING_GITHUB_TOKEN',
  'GITHUB_APP_NOT_CONFIGURED',
  'INVALID_OAUTH_STATE',
  'PROFILE_REPO_MISSING',
  'INSUFFICIENT_PERMISSIONS',
  'BRANCH_PROTECTED',
  'GITHUB_PUBLISH_FAILED',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'UNAUTHORIZED',
  'DB_UNAVAILABLE',
  'RATE_LIMITED',
  'REQUEST_TIMEOUT',
  'INTERNAL_ERROR',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export interface ApiMeta {
  requestId: string;
  dataSource: 'github_graphql' | 'github_rest_partial' | 'cache' | 'demo' | 'server' | 'database';
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  completeness?: DataCompleteness;
  rateLimitRemaining?: number | null;
  rateLimitResetAt?: string | null;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  meta: ApiMeta;
  error?: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
}
