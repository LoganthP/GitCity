// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '@gitcity/shared-types';
import { ContextualInspector } from './ContextualInspector.js';

describe('ContextualInspector UI', () => {
  it('displays explicit unavailable commit indicator when commitCount is null', () => {
    const building: CityBuilding = {
      id: 'b1',
      repoId: 'r1',
      name: 'rest-only-repo',
      nameWithOwner: 'user/rest-only-repo',
      description: 'Sample repo without GraphQL commits',
      htmlUrl: 'https://github.com/user/rest-only-repo',
      districtId: 'typescript',
      primaryLanguage: 'TypeScript',
      color: '#3178c6',
      accentColor: '#3178c6',
      position: { x: 0, y: 0, z: 0 },
      footprint: { width: 3, depth: 3 },
      height: 3.2,
      floors: 4,
      styleVariant: 'modern_tower',
      isArchived: false,
      isFork: false,
      activityDataAvailable: false,
      illuminationLevel: 0.4,
      hasStarMonument: false,
      starMonumentTier: 0,
      satelliteCount: 0,
      hasConstructionActivity: false,
      hasInfrastructurePylon: false,
      isAggregatedCluster: false,
      aggregatedRepoCount: 1,
      metrics: {
        stars: 12,
        forks: 2,
        commitCount: null,
        commitCountScope: 'unavailable',
        pullRequestsCount: null,
        openIssuesCount: 1,
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        pushedAt: null,
        topics: [],
      },
    };

    render(
      <ContextualInspector
        building={building}
        district={null}
        calendarTile={null}
        onClose={() => {}}
      />,
    );

    expect(screen.getByText('rest-only-repo')).toBeDefined();
    expect(screen.getByText('Unavailable without GraphQL token')).toBeDefined();
    expect(screen.getByText('Commit History Unavailable')).toBeDefined();
  });
});
