import type { CityBuilding, CityDistrict, CityModel } from '@gitcity/shared-types';
import { getThemeById } from '@gitcity/theme-sdk';

/** Rows in these lists are buildings; a cluster building stands for several small repositories. */
export type RepoSort = 'stars' | 'updated' | 'name' | 'commits';

/**
 * The server uses the theme for exactly two things: `themeId` and each building's default style.
 * Applying them here lets a theme change reuse the city already in memory instead of refetching it.
 */
export function withTheme(city: CityModel, themeId: string): CityModel {
  if (city.themeId === themeId) return city;
  const theme = getThemeById(themeId);
  return {
    ...city,
    themeId: theme.id,
    buildings: city.buildings.map((b) => ({ ...b, styleVariant: theme.buildingDefaults.styleVariant })),
  };
}

export function buildingsInDistrict(city: CityModel, districtId: string): CityBuilding[] {
  return city.buildings.filter((b) => b.districtId === districtId);
}

export function searchBuildings(buildings: CityBuilding[], query: string): CityBuilding[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return buildings;
  return buildings.filter((b) => {
    const text = [b.name, b.primaryLanguage ?? '', b.description ?? '', ...b.metrics.topics]
      .join(' ')
      .toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export function sortBuildings(buildings: CityBuilding[], sort: RepoSort): CityBuilding[] {
  const byName = (a: CityBuilding, b: CityBuilding) => a.name.localeCompare(b.name);
  return [...buildings].sort((a, b) => {
    if (sort === 'stars') return b.metrics.stars - a.metrics.stars || byName(a, b);
    if (sort === 'commits') {
      return (b.metrics.commitCount ?? -1) - (a.metrics.commitCount ?? -1) || byName(a, b);
    }
    if (sort === 'updated') return b.metrics.updatedAt.localeCompare(a.metrics.updatedAt) || byName(a, b);
    return byName(a, b);
  });
}

export interface DistrictSummary {
  district: CityDistrict;
  repos: number;
  stars: number;
  forks: number;
  /** Null when GitHub did not report commits for every repository in the district. */
  commits: number | null;
  /** Share of all repositories in the city, 0..1. */
  share: number;
}

export function summariseDistricts(city: CityModel): DistrictSummary[] {
  const total = city.districts.reduce((n, d) => n + d.representedReposCount, 0) || 1;
  return city.districts
    .map((district) => {
      const own = buildingsInDistrict(city, district.id);
      const known = own.length > 0 && own.every((b) => b.metrics.commitCount !== null);
      return {
        district,
        repos: district.representedReposCount,
        stars: district.totalStars,
        forks: own.reduce((n, b) => n + b.metrics.forks, 0),
        commits: known ? own.reduce((n, b) => n + (b.metrics.commitCount ?? 0), 0) : null,
        share: district.representedReposCount / total,
      };
    })
    .sort((a, b) => b.repos - a.repos);
}

export function districtLanguages(buildings: CityBuilding[]): Array<{ language: string; color: string; count: number }> {
  const seen = new Map<string, { language: string; color: string; count: number }>();
  for (const b of buildings) {
    const language = b.primaryLanguage ?? 'Unspecified';
    const row = seen.get(language) ?? { language, color: b.color, count: 0 };
    row.count += b.aggregatedRepoCount || 1;
    seen.set(language, row);
  }
  return [...seen.values()].sort((a, b) => b.count - a.count);
}

export function formatDate(iso: string | null): string {
  if (!iso) return 'Not available';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
