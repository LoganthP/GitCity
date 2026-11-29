import { evaluateAchievements } from '@gitcity/achievements';
import type {
  BuildingStyleVariant,
  CalendarParkTile,
  CityBuilding,
  CityComparison,
  CityDistrict,
  CityLandmark,
  CityModel,
  CityRoadSegment,
  DistrictId,
  EnergyTower,
  NormalizedGitHubDataset,
  RepositoryRecord,
  TimelineFrame,
  TimelineResponse,
} from '@gitcity/shared-types';
import { getThemeById } from '@gitcity/theme-sdk';
import { assignDistrict, DISTRICT_CATALOG } from './districts.js';
import { createSeededRng } from './prng.js';
import { createCenteredBox, SpatialIndex } from './spatial.js';

export const CITY_ENGINE_VERSION = '1.0.0';

export interface CityGenerationOptions {
  themeId?: string;
  seed?: string;
  aggregationThreshold?: number;
  districtSpacing?: number;
  buildingStyleOverride?: 'theme_default' | 'modern' | 'stepped' | 'minimal' | 'voxel';
  referenceTimestamp?: string;
}

const STYLE_OVERRIDE_MAP: Record<
  Exclude<NonNullable<CityGenerationOptions['buildingStyleOverride']>, 'theme_default'>,
  BuildingStyleVariant
> = {
  modern: 'modern_tower',
  stepped: 'stepped_campus',
  minimal: 'minimal_prism',
  voxel: 'voxel_block',
};

/**
 * Logarithmic building height normalization.
 * When repository-specific commit count is unavailable, returns a neutral height
 * and marks activityDataAvailable = false so height is never misrepresented as commits.
 */
export function computeBuildingHeight(repo: RepositoryRecord): {
  height: number;
  floors: number;
  activityDataAvailable: boolean;
} {
  if (repo.commitCount === null) {
    // Neutral baseline proportional only to modest star/archived metadata
    const neutralHeight = repo.isArchived ? 2.4 : 2.8 + Math.min(1.4, Math.log1p(repo.stargazerCount) * 0.25);
    const height = Math.round(neutralHeight * 100) / 100;
    return {
      height,
      floors: Math.max(2, Math.round(height * 1.4)),
      activityDataAvailable: false,
    };
  }

  const commitTerm = Math.log1p(repo.commitCount) * 2.45;
  const starBonus = Math.log1p(repo.stargazerCount) * 0.55;
  const rawHeight = 2.2 + commitTerm + starBonus;
  const clamped = Math.min(34, Math.max(2.2, rawHeight));
  const height = Math.round(clamped * 100) / 100;
  return {
    height,
    floors: Math.max(2, Math.round(height * 1.6)),
    activityDataAvailable: true,
  };
}

function computeIllumination(repo: RepositoryRecord, refTimeMs: number): number {
  const pushedOrUpdated = repo.pushedAt ?? repo.updatedAt;
  const ts = Date.parse(pushedOrUpdated);
  if (Number.isNaN(ts)) return 0.25;
  const daysAgo = Math.max(0, (refTimeMs - ts) / 86_400_000);
  if (daysAgo <= 7) return 1.0;
  if (daysAgo <= 30) return 0.82;
  if (daysAgo <= 90) return 0.6;
  if (daysAgo <= 365) return 0.35;
  return repo.isArchived ? 0.1 : 0.2;
}

function computeCityLevel(dataset: NormalizedGitHubDataset): { level: number; title: string } {
  const score =
    dataset.totalPublicRepositoriesReported * 8 +
    Math.min(5000, dataset.totals.stars) * 0.5 +
    (dataset.calendar.totalContributions ?? 0) * 0.4 +
    dataset.calendar.longestStreak * 6;

  const level = Math.max(1, Math.floor(Math.sqrt(score / 25)) + 1);
  if (level >= 40) return { level, title: 'Global Metropolis' };
  if (level >= 25) return { level, title: 'Skyline Capital' };
  if (level >= 15) return { level, title: 'Innovation Hub' };
  if (level >= 8) return { level, title: 'Growing Township' };
  if (level >= 3) return { level, title: 'Frontier Settlement' };
  return { level, title: 'Founding Outpost' };
}

/**
 * Generates deterministic spiral grid candidate coordinates around a center.
 */
function* spiralOffsets(step: number): Generator<{ dx: number; dz: number }> {
  yield { dx: 0, dz: 0 };
  for (let ring = 1; ring < 40; ring += 1) {
    for (let x = -ring; x <= ring; x += 1) {
      yield { dx: x * step, dz: -ring * step };
      yield { dx: x * step, dz: ring * step };
    }
    for (let z = -ring + 1; z <= ring - 1; z += 1) {
      yield { dx: -ring * step, dz: z * step };
      yield { dx: ring * step, dz: z * step };
    }
  }
}

export function generateCityModel(
  dataset: NormalizedGitHubDataset,
  options: CityGenerationOptions = {},
): CityModel {
  const theme = getThemeById(options.themeId);
  const seed = options.seed ?? `${dataset.username.toLowerCase()}:${CITY_ENGINE_VERSION}`;
  const rng = createSeededRng(seed);
  const spacingScale = options.districtSpacing ?? 1.0;
  const aggregationThreshold = options.aggregationThreshold ?? 350;
  const refTimeMs = Date.parse(options.referenceTimestamp ?? dataset.fetchedAt) || Date.now();

  const spatial = new SpatialIndex();

  // Reserve central civic plaza
  spatial.insert(createCenteredBox(0, 0, 10, 10));

  // Group repositories by district deterministically
  const byDistrict = new Map<DistrictId, RepositoryRecord[]>();
  for (const repo of dataset.repositories) {
    const dId = assignDistrict(repo);
    const list = byDistrict.get(dId);
    if (list) {
      list.push(repo);
    } else {
      byDistrict.set(dId, [repo]);
    }
  }

  // Sort districts by canonical sector order so positions remain stable across refreshes
  const activeDistrictIds = Array.from(byDistrict.keys()).sort(
    (a, b) => DISTRICT_CATALOG[a].sectorOrder - DISTRICT_CATALOG[b].sectorOrder,
  );

  // Assign macro district centers around the central plaza in concentric rings
  const districtCenterMap = new Map<DistrictId, { x: number; z: number }>();
  const ringRadius = 24 * spacingScale;
  activeDistrictIds.forEach((dId, idx) => {
    const list = byDistrict.get(dId)!;
    // Sort repos oldest-first, then stable ID so newly created repos append to the outer ring
    list.sort((a, b) => {
      const dateCmp = a.createdAt.localeCompare(b.createdAt);
      return dateCmp !== 0 ? dateCmp : a.id.localeCompare(b.id);
    });

    const ring = Math.floor(idx / 6);
    const angleIdx = idx % 6;
    const angle = (angleIdx / Math.min(6, activeDistrictIds.length || 1)) * Math.PI * 2 + ring * 0.45;
    const radius = ringRadius * (1 + ring * 0.85);
    districtCenterMap.set(dId, {
      x: Math.round(Math.cos(angle) * radius * 10) / 10,
      z: Math.round(Math.sin(angle) * radius * 10) / 10,
    });
  });

  // Aggregate excess repositories for very large profiles (1,000+ repos)
  const buildings: CityBuilding[] = [];
  const districts: CityDistrict[] = [];
  const roads: CityRoadSegment[] = [];
  let aggregatedClustersCount = 0;

  const totalRepos = dataset.repositories.length;
  const shouldAggregate = totalRepos > aggregationThreshold;

  const styleOverride =
    options.buildingStyleOverride && options.buildingStyleOverride !== 'theme_default'
      ? STYLE_OVERRIDE_MAP[options.buildingStyleOverride]
      : theme.buildingDefaults.styleVariant;

  for (const dId of activeDistrictIds) {
    const def = DISTRICT_CATALOG[dId];
    const center = districtCenterMap.get(dId)!;
    const repos = byDistrict.get(dId)!;

    // Arterial road from central plaza to district center
    roads.push({
      id: `road-plaza-${dId}`,
      x1: 0,
      z1: 0,
      x2: center.x,
      z2: center.z,
      width: 2.2,
      kind: 'arterial',
    });

    // Determine individual vs clustered repos when exceeding threshold
    const districtQuota = shouldAggregate
      ? Math.max(8, Math.round((repos.length / totalRepos) * aggregationThreshold))
      : repos.length;

    // Keep highest-signal repos individual while preserving stable order
    let individualRepos = repos;
    let clusteredRepos: RepositoryRecord[] = [];
    if (shouldAggregate && repos.length > districtQuota) {
      const scored = [...repos].sort((a, b) => {
        const scoreA = a.stargazerCount * 3 + (a.commitCount ?? 0);
        const scoreB = b.stargazerCount * 3 + (b.commitCount ?? 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return a.id.localeCompare(b.id);
      });
      const keepIds = new Set(scored.slice(0, districtQuota).map((r) => r.id));
      individualRepos = repos.filter((r) => keepIds.has(r.id));
      clusteredRepos = repos.filter((r) => !keepIds.has(r.id));
    }

    let minX = center.x;
    let maxX = center.x;
    let minZ = center.z;
    let maxZ = center.z;
    let districtStars = 0;
    for (const r of repos) districtStars += r.stargazerCount;

    const placeSlot = (width: number, depth: number): { x: number; z: number } => {
      const step = 4.8 * spacingScale;
      for (const offset of spiralOffsets(step)) {
        const cx = Math.round((center.x + offset.dx) * 100) / 100;
        const cz = Math.round((center.z + offset.dz) * 100) / 100;
        const candidate = createCenteredBox(cx, cz, width, depth);
        if (!spatial.collides(candidate, 0.75)) {
          spatial.insert(candidate);
          minX = Math.min(minX, candidate.minX);
          maxX = Math.max(maxX, candidate.maxX);
          minZ = Math.min(minZ, candidate.minZ);
          maxZ = Math.max(maxZ, candidate.maxZ);
          return { x: cx, z: cz };
        }
      }
      return { x: center.x, z: center.z };
    };

    for (const repo of individualRepos) {
      const { height, floors, activityDataAvailable } = computeBuildingHeight(repo);
      const sizeScale = 2.4 + Math.min(1.8, Math.log1p(repo.stargazerCount + repo.forkCount) * 0.28);
      const jitter = 0.92 + rng() * 0.16;
      const width = Math.round(sizeScale * jitter * 100) / 100;
      const depth = Math.round(sizeScale * (2 - jitter) * 100) / 100;
      const pos = placeSlot(width, depth);

      const starTier =
        repo.stargazerCount >= 1000
          ? 3
          : repo.stargazerCount >= 100
            ? 2
            : repo.stargazerCount >= 10
              ? 1
              : 0;

      const satelliteCount = Math.min(6, Math.floor(Math.log2(repo.forkCount + 1)));
      const hasConstructionActivity = (repo.pullRequestsCount ?? 0) > 0;
      const hasInfrastructurePylon = (repo.openIssuesCount ?? 0) > 0;

      buildings.push({
        id: `bldg-${repo.id}`,
        repoId: repo.id,
        name: repo.name,
        nameWithOwner: repo.nameWithOwner,
        description: repo.description,
        htmlUrl: repo.htmlUrl,
        districtId: dId,
        primaryLanguage: repo.primaryLanguage,
        color: repo.primaryLanguageColor ?? def.accentColor,
        accentColor: def.accentColor,
        position: { x: pos.x, y: 0, z: pos.z },
        footprint: { width, depth },
        height,
        floors,
        styleVariant: styleOverride,
        isArchived: repo.isArchived,
        isFork: repo.isFork,
        activityDataAvailable,
        illuminationLevel: computeIllumination(repo, refTimeMs),
        hasStarMonument: starTier > 0,
        starMonumentTier: starTier,
        satelliteCount,
        hasConstructionActivity,
        hasInfrastructurePylon,
        isAggregatedCluster: false,
        aggregatedRepoCount: 1,
        metrics: {
          stars: repo.stargazerCount,
          forks: repo.forkCount,
          commitCount: repo.commitCount,
          commitCountScope: repo.commitCountScope,
          pullRequestsCount: repo.pullRequestsCount,
          openIssuesCount: repo.openIssuesCount,
          createdAt: repo.createdAt,
          updatedAt: repo.updatedAt,
          pushedAt: repo.pushedAt,
          topics: repo.topics,
        },
      });
    }

    // Group remainder into deterministic district cluster towers
    if (clusteredRepos.length > 0) {
      const clusterSize = Math.max(1, Math.ceil(clusteredRepos.length / 4));
      for (let i = 0; i < clusteredRepos.length; i += clusterSize) {
        const chunk = clusteredRepos.slice(i, i + clusterSize);
        const lead = chunk[0]!;
        const totalChunkStars = chunk.reduce((acc, r) => acc + r.stargazerCount, 0);
        const totalChunkForks = chunk.reduce((acc, r) => acc + r.forkCount, 0);
        const totalChunkCommits = chunk.every((r) => r.commitCount !== null)
          ? chunk.reduce((acc, r) => acc + (r.commitCount ?? 0), 0)
          : null;
        const height =
          totalChunkCommits !== null
            ? Math.min(26, 4 + Math.log1p(totalChunkCommits) * 1.8)
            : 4.5 + Math.min(4, Math.log1p(chunk.length) * 1.4);

        const pos = placeSlot(4.0, 4.0);
        aggregatedClustersCount += 1;
        buildings.push({
          id: `cluster-${dId}-${i}`,
          repoId: lead.id,
          name: `${def.name} Cluster (${chunk.length} repos)`,
          nameWithOwner: `${dataset.username}/${dId}-cluster-${i}`,
          description: `Aggregated cluster representing ${chunk.length} repositories in ${def.name}: ${chunk
            .slice(0, 5)
            .map((r) => r.name)
            .join(', ')}${chunk.length > 5 ? ', …' : ''}.`,
          htmlUrl: dataset.profile.htmlUrl,
          districtId: dId,
          primaryLanguage: lead.primaryLanguage,
          color: def.accentColor,
          accentColor: def.accentColor,
          position: { x: pos.x, y: 0, z: pos.z },
          footprint: { width: 4.0, depth: 4.0 },
          height: Math.round(height * 100) / 100,
          floors: Math.max(3, Math.round(height * 1.5)),
          styleVariant: styleOverride,
          isArchived: chunk.every((r) => r.isArchived),
          isFork: chunk.every((r) => r.isFork),
          activityDataAvailable: totalChunkCommits !== null,
          illuminationLevel: 0.5,
          hasStarMonument: totalChunkStars >= 10,
          starMonumentTier: totalChunkStars >= 100 ? 2 : totalChunkStars >= 10 ? 1 : 0,
          satelliteCount: Math.min(6, Math.floor(Math.log2(totalChunkForks + 1))),
          hasConstructionActivity: false,
          hasInfrastructurePylon: false,
          isAggregatedCluster: true,
          aggregatedRepoCount: chunk.length,
          metrics: {
            stars: totalChunkStars,
            forks: totalChunkForks,
            commitCount: totalChunkCommits,
            commitCountScope: totalChunkCommits !== null ? 'default_branch_total' : 'unavailable',
            pullRequestsCount: null,
            openIssuesCount: null,
            createdAt: lead.createdAt,
            updatedAt: lead.updatedAt,
            pushedAt: lead.pushedAt,
            topics: [],
          },
        });
      }
    }

    districts.push({
      id: dId,
      name: def.name,
      description: def.description,
      accentColor: def.accentColor,
      center,
      bounds: {
        minX: minX - 2,
        maxX: maxX + 2,
        minZ: minZ - 2,
        maxZ: maxZ + 2,
      },
      buildingCount: buildings.filter((b) => b.districtId === dId).length,
      representedReposCount: repos.length,
      totalStars: districtStars,
      signPosition: { x: center.x, z: minZ - 2.6 },
    });
  }

  // Contribution Calendar Park placed cleanly outside occupied city bounds
  let cityMaxZ = 16;
  for (const box of spatial.getAll()) {
    if (box.maxZ > cityMaxZ) cityMaxZ = box.maxZ;
  }

  const parkOriginX = -26;
  const parkOriginZ = Math.round((cityMaxZ + 12) * 10) / 10;
  const tileStep = 1.05;
  const parkWidth = 53 * tileStep;
  const parkDepth = 7 * tileStep;

  spatial.insert({
    minX: parkOriginX - 2,
    maxX: parkOriginX + parkWidth + 2,
    minZ: parkOriginZ - 2,
    maxZ: parkOriginZ + parkDepth + 2,
  });

  roads.push({
    id: 'road-calendar-park',
    x1: 0,
    z1: 0,
    x2: parkOriginX + parkWidth / 2,
    z2: parkOriginZ - 1.5,
    width: 1.8,
    kind: 'park_path',
  });

  const calendarTiles: CalendarParkTile[] = dataset.calendar.days.map((day) => {
    const height =
      day.contributionCount === 0
        ? 0.14
        : Math.round((0.25 + Math.min(3.4, Math.log1p(day.contributionCount) * 0.85)) * 100) / 100;
    return {
      date: day.date,
      count: day.contributionCount,
      level: day.level,
      weekIndex: day.weekIndex,
      weekday: day.weekday,
      position: {
        x: Math.round((parkOriginX + day.weekIndex * tileStep) * 100) / 100,
        z: Math.round((parkOriginZ + day.weekday * tileStep) * 100) / 100,
      },
      height,
      hasMonument: day.level === 'FOURTH_QUARTILE' && day.contributionCount >= 10,
      hasGarden: day.contributionCount > 0 && day.weekday % 2 === 0,
    };
  });

  // Energy towers representing contribution streaks
  const energyTowers: EnergyTower[] = [];
  if (dataset.calendar.longestStreak > 0) {
    const pos = { x: -4.2, z: -4.2 };
    energyTowers.push({
      id: 'tower-longest-streak',
      label: `Longest Streak (${dataset.calendar.longestStreak}d)`,
      streakDays: dataset.calendar.longestStreak,
      position: pos,
      height: Math.min(18, 4 + Math.log1p(dataset.calendar.longestStreak) * 3.1),
      pulseIntensity: Math.min(1, dataset.calendar.longestStreak / 60),
    });
  }
  if (dataset.calendar.currentStreak > 0) {
    const pos = { x: 4.2, z: -4.2 };
    energyTowers.push({
      id: 'tower-current-streak',
      label: `Current Streak (${dataset.calendar.currentStreak}d)`,
      streakDays: dataset.calendar.currentStreak,
      position: pos,
      height: Math.min(16, 3.5 + Math.log1p(dataset.calendar.currentStreak) * 2.9),
      pulseIntensity: Math.min(1, 0.4 + dataset.calendar.currentStreak / 30),
    });
  }

  // Collectible landmarks from GitCity achievements
  const achievements = evaluateAchievements(dataset);
  const landmarks: CityLandmark[] = achievements
    .filter((a) => a.unlocked)
    .slice(0, 8)
    .map((ach, index) => {
      const angle = (index / 8) * Math.PI * 2;
      const r = 8.5;
      const lx = Math.round(Math.cos(angle) * r * 100) / 100;
      const lz = Math.round(Math.sin(angle) * r * 100) / 100;
      return {
        id: `landmark-${ach.id}`,
        achievementId: ach.id,
        title: ach.title,
        position: { x: lx, z: lz },
        kind: ach.landmarkKind,
        unlocked: true,
      };
    });

  // Overall city bounding box
  let boundMinX = -32;
  let boundMaxX = 32;
  let boundMinZ = -32;
  let boundMaxZ = 32;
  for (const box of spatial.getAll()) {
    boundMinX = Math.min(boundMinX, box.minX - 6);
    boundMaxX = Math.max(boundMaxX, box.maxX + 6);
    boundMinZ = Math.min(boundMinZ, box.minZ - 6);
    boundMaxZ = Math.max(boundMaxZ, box.maxZ + 6);
  }

  const { level, title } = computeCityLevel(dataset);

  return {
    engineVersion: CITY_ENGINE_VERSION,
    seed,
    username: dataset.username,
    isDemo: dataset.isDemo,
    themeId: theme.id,
    foundationDate: dataset.profile.createdAt,
    cityLevel: level,
    cityTitle: title,
    bounds: {
      minX: Math.round(boundMinX),
      maxX: Math.round(boundMaxX),
      minZ: Math.round(boundMinZ),
      maxZ: Math.round(boundMaxZ),
      width: Math.max(64, Math.round(boundMaxX - boundMinX)),
      depth: Math.max(64, Math.round(boundMaxZ - boundMinZ)),
    },
    districts,
    buildings,
    roads,
    calendarPark: {
      origin: { x: parkOriginX, z: parkOriginZ },
      width: parkWidth,
      depth: parkDepth,
      available: dataset.calendar.available,
      tiles: calendarTiles,
    },
    energyTowers,
    landmarks,
    stats: {
      totalRepositories: dataset.totalPublicRepositoriesReported,
      representedRepositories: dataset.repositories.length,
      totalBuildings: buildings.length,
      aggregatedClustersCount,
      totalStars: dataset.totals.stars,
      totalForks: dataset.totals.forks,
      totalContributions: dataset.calendar.totalContributions,
      totalCommits: dataset.totals.recordedCommits,
      longestStreak: dataset.calendar.longestStreak,
      currentStreak: dataset.calendar.currentStreak,
      activeDays: dataset.calendar.activeDays,
      languagesCount: dataset.languageBreakdown.filter((l) => l.language !== 'Unspecified').length,
    },
    profile: dataset.profile,
    languageBreakdown: dataset.languageBreakdown,
    completeness: dataset.completeness,
    dataSource: dataset.dataSource,
    fetchedAt: dataset.fetchedAt,
  };
}

/**
 * Builds a transparent historical timeline from actual repository creation dates
 * and available calendar contribution records without fabricating historical stars or forks.
 */
export function buildTimeline(
  dataset: NormalizedGitHubDataset,
  selectedYear?: number | null,
): TimelineResponse {
  const availableYears = [...dataset.profile.contributionYears].sort((a, b) => a - b);
  const createdYear = new Date(dataset.profile.createdAt).getUTCFullYear();
  const currentYear = new Date(dataset.fetchedAt).getUTCFullYear();
  const targetYear =
    selectedYear ??
    (availableYears.length > 0 ? availableYears[availableYears.length - 1]! : currentYear);

  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  // Aggregate available calendar days by YYYY-MM
  const contribByMonth = new Map<string, number>();
  if (dataset.calendar.available) {
    for (const day of dataset.calendar.days) {
      const ym = day.date.slice(0, 7);
      contribByMonth.set(ym, (contribByMonth.get(ym) ?? 0) + day.contributionCount);
    }
  }

  const frames: TimelineFrame[] = [];
  let cumulativeContribs = 0;

  for (let month = 1; month <= 12; month += 1) {
    const mm = String(month).padStart(2, '0');
    const periodKey = `${targetYear}-${mm}`;
    const endOfMonthIso = new Date(Date.UTC(targetYear, month, 0, 23, 59, 59)).toISOString();

    const reposUpToMonth = dataset.repositories.filter((r) => r.createdAt <= endOfMonthIso);
    const newReposInMonth = dataset.repositories
      .filter((r) => r.createdAt.startsWith(periodKey))
      .map((r) => r.name);

    const hasCalendarMonth = dataset.calendar.available && contribByMonth.has(periodKey);
    const contribs = hasCalendarMonth ? (contribByMonth.get(periodKey) ?? 0) : null;
    if (contribs !== null) cumulativeContribs += contribs;

    const milestones: string[] = [];
    if (targetYear === createdYear && month === new Date(dataset.profile.createdAt).getUTCMonth() + 1) {
      milestones.push('GitHub Account Founded');
    }
    if (newReposInMonth.length >= 3) {
      milestones.push(`Launched ${newReposInMonth.length} repositories`);
    }

    frames.push({
      periodKey,
      label: `${monthNames[month - 1]} ${targetYear}`,
      year: targetYear,
      month,
      cumulativeRepositories: reposUpToMonth.length,
      newRepositoriesInPeriod: newReposInMonth,
      contributionsInPeriod: contribs,
      cumulativeContributionsInYear: dataset.calendar.available ? cumulativeContribs : null,
      milestones,
    });
  }

  return {
    username: dataset.username,
    selectedYear: targetYear,
    availableYears,
    frames,
    completenessNote:
      'Reconstructed from actual public repository creation dates and retrieved contribution calendar days. GitHub APIs do not expose historical star/fork snapshots or deleted repositories.',
    isReconstructed: true,
  };
}

export function compareCities(
  leftDataset: NormalizedGitHubDataset,
  rightDataset: NormalizedGitHubDataset,
  options: { themeId?: string; alignedYear?: number | null } = {},
): CityComparison {
  const left = generateCityModel(leftDataset, { themeId: options.themeId });
  const right = generateCityModel(rightDataset, { themeId: options.themeId });
  const leftAchievements = evaluateAchievements(leftDataset);
  const rightAchievements = evaluateAchievements(rightDataset);

  return {
    left,
    right,
    leftAchievements,
    rightAchievements,
    alignedYear: options.alignedYear ?? leftDataset.calendar.year ?? null,
    metricDefinitions: [
      {
        key: 'repositories',
        label: 'Public Repositories',
        leftValue: left.stats.totalRepositories,
        rightValue: right.stats.totalRepositories,
        note: 'Total public repositories reported on the profile.',
      },
      {
        key: 'contributions',
        label: 'Contributions (Period)',
        leftValue: left.stats.totalContributions,
        rightValue: right.stats.totalContributions,
        note: 'Public contributions within the selected calendar window (null if unavailable).',
      },
      {
        key: 'stars',
        label: 'Stars Received',
        leftValue: left.stats.totalStars,
        rightValue: right.stats.totalStars,
        note: 'Sum of current stargazers across fetched public repositories.',
      },
      {
        key: 'forks',
        label: 'Forks Received',
        leftValue: left.stats.totalForks,
        rightValue: right.stats.totalForks,
        note: 'Sum of current forks across fetched public repositories.',
      },
      {
        key: 'languages',
        label: 'Primary Languages',
        leftValue: left.stats.languagesCount,
        rightValue: right.stats.languagesCount,
        note: 'Distinct primary languages detected across fetched repositories.',
      },
      {
        key: 'longestStreak',
        label: 'Longest Streak (Days)',
        leftValue: leftDataset.calendar.available ? left.stats.longestStreak : null,
        rightValue: rightDataset.calendar.available ? right.stats.longestStreak : null,
        note: 'Consecutive active contribution days in the selected calendar window.',
      },
      {
        key: 'activeDays',
        label: 'Active Days',
        leftValue: leftDataset.calendar.available ? left.stats.activeDays : null,
        rightValue: rightDataset.calendar.available ? right.stats.activeDays : null,
        note: 'Days with at least one recorded contribution in the selected window.',
      },
    ],
    disclaimer:
      'City comparison visualizes observable public GitHub activity using identical metric definitions. Activity counts reflect public repository patterns rather than engineering quality or private work.',
  };
}
