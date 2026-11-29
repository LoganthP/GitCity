import { describe, expect, it } from 'vitest';
import {
  assignDistrict,
  buildTimeline,
  computeBuildingHeight,
  createSeededRng,
  generateCityModel,
  SpatialIndex,
} from '../../packages/city-engine/src/index.js';
import { normalizeGitHubFetchResult } from '../../packages/data-normalizer/src/index.js';
import type { RepositoryRecord } from '../../packages/shared-types/src/index.js';
import { makeMockFetchResult, makeMockRepo } from '../fixtures/githubFixtures.js';

describe('City Engine — Determinism, Height, Districts & Collision', () => {
  it('produces identical sequence from createSeededRng for identical seeds', () => {
    const a = createSeededRng('octocat:1.0.0');
    const b = createSeededRng('octocat:1.0.0');
    const c = createSeededRng('gaearon:1.0.0');

    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    const seqC = Array.from({ length: 10 }, () => c());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
  });

  it('generates identical CityModel outputs for identical inputs, theme, and seed', () => {
    const dataset = normalizeGitHubFetchResult(makeMockFetchResult('testdev'));
    const city1 = generateCityModel(dataset, { themeId: 'sakura' });
    const city2 = generateCityModel(dataset, { themeId: 'sakura' });

    expect(city1).toEqual(city2);
  });

  it('normalizes building heights logarithmically and flags unavailable commit history', () => {
    const repoLow: RepositoryRecord = {
      id: '1',
      name: 'low',
      nameWithOwner: 'u/low',
      description: null,
      htmlUrl: 'https://github.com/u/low',
      primaryLanguage: 'TypeScript',
      primaryLanguageColor: '#3178c6',
      languages: [],
      stargazerCount: 0,
      forkCount: 0,
      openIssuesCount: 0,
      pullRequestsCount: 0,
      commitCount: 10,
      commitCountScope: 'default_branch_total',
      diskUsageKb: 10,
      isArchived: false,
      isFork: false,
      topics: [],
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-01T00:00:00Z',
      pushedAt: null,
    };

    const repoMega: RepositoryRecord = {
      ...repoLow,
      id: '2',
      name: 'mega',
      commitCount: 100_000,
    };

    const repoUnavailable: RepositoryRecord = {
      ...repoLow,
      id: '3',
      name: 'unavail',
      commitCount: null,
      commitCountScope: 'unavailable',
    };

    const hLow = computeBuildingHeight(repoLow);
    const hMega = computeBuildingHeight(repoMega);
    const hUnavail = computeBuildingHeight(repoUnavailable);

    expect(hLow.activityDataAvailable).toBe(true);
    expect(hMega.height).toBeGreaterThan(hLow.height);
    expect(hMega.height).toBeLessThanOrEqual(34); // capped so mega-repos don't break skyline
    expect(hUnavail.activityDataAvailable).toBe(false);
  });

  it('assigns districts strictly from primaryLanguage and topics, never repository name', () => {
    const dataset = normalizeGitHubFetchResult({
      ...makeMockFetchResult('testdev'),
      repositories: [
        makeMockRepo({
          id: 'R_name_trap',
          name: 'rust-kubernetes-react-app',
          primaryLanguage: null,
          repositoryTopics: { nodes: [] },
        }),
        makeMockRepo({
          id: 'R_topic_devops',
          name: 'infra',
          primaryLanguage: null,
          repositoryTopics: { nodes: [{ topic: { name: 'terraform' } }] },
        }),
      ],
    });

    expect(assignDistrict(dataset.repositories[0]!)).toBe('uncategorized');
    expect(assignDistrict(dataset.repositories[1]!)).toBe('devops');
  });

  it('guarantees zero overlapping building footprints in spatial placement', () => {
    const manyRepos = Array.from({ length: 65 }).map((_, i) =>
      makeMockRepo({
        id: `R_many_${i}`,
        name: `repo-${i}`,
        primaryLanguage:
          i % 3 === 0
            ? { name: 'TypeScript', color: '#3178c6' }
            : i % 3 === 1
              ? { name: 'Python', color: '#3572A5' }
              : { name: 'Rust', color: '#dea584' },
        stargazerCount: i * 15,
        createdAt: `2024-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
      }),
    );

    const raw = makeMockFetchResult('bigbuilder');
    raw.repositories = manyRepos;
    raw.user!.repositories.totalCount = manyRepos.length;

    const dataset = normalizeGitHubFetchResult(raw);
    const city = generateCityModel(dataset);

    const index = new SpatialIndex();
    for (const b of city.buildings) {
      const box = {
        minX: b.position.x - b.footprint.width / 2,
        maxX: b.position.x + b.footprint.width / 2,
        minZ: b.position.z - b.footprint.depth / 2,
        maxZ: b.position.z + b.footprint.depth / 2,
      };
      expect(index.collides(box, 0)).toBe(false);
      index.insert(box);
    }
  });

  it('aggregates 1,000+ repositories while reporting exact represented count', () => {
    const hugeRepos = Array.from({ length: 1050 }).map((_, i) =>
      makeMockRepo({
        id: `R_huge_${i}`,
        name: `service-${i}`,
        primaryLanguage:
          i % 2 === 0
            ? { name: 'Go', color: '#00ADD8' }
            : { name: 'TypeScript', color: '#3178c6' },
      }),
    );

    const raw = makeMockFetchResult('megabuilder');
    raw.repositories = hugeRepos;
    raw.user!.repositories.totalCount = hugeRepos.length;

    const dataset = normalizeGitHubFetchResult(raw);
    const city = generateCityModel(dataset, { aggregationThreshold: 200 });

    expect(city.stats.representedRepositories).toBe(1050);
    expect(city.stats.aggregatedClustersCount).toBeGreaterThan(0);
    expect(city.buildings.length).toBeLessThan(300);
  });

  it('builds reconstructed timeline from actual repo creation dates without fabricating history', () => {
    const dataset = normalizeGitHubFetchResult(makeMockFetchResult('testdev'));
    const timeline = buildTimeline(dataset, 2026);

    expect(timeline.isReconstructed).toBe(true);
    expect(timeline.frames).toHaveLength(12);
    expect(timeline.frames[11]!.cumulativeRepositories).toBe(5);
  });
});
