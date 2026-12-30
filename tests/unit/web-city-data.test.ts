import { describe, expect, it } from 'vitest';
import {
  buildingsInDistrict,
  searchBuildings,
  sortBuildings,
  summariseDistricts,
  withTheme,
} from '../../apps/web/src/utils/cityData.js';
import { initialQualityPreset } from '../../apps/web/src/utils/qualityPreset.js';
import { generateCityModel } from '../../packages/city-engine/src/index.js';
import { createDemoDataset } from '../../packages/data-normalizer/src/index.js';
import { recommendQualityPreset } from '../../packages/renderer-3d/src/index.js';
import { listThemes } from '../../packages/theme-sdk/src/index.js';

const dataset = createDemoDataset();
const city = generateCityModel(dataset, { themeId: 'emerald' });

describe('City data helpers used by the explorer', () => {
  it('re-themes a loaded city exactly as the server would build it', () => {
    for (const { id } of listThemes()) {
      expect(withTheme(city, id)).toEqual(generateCityModel(dataset, { themeId: id }));
    }
    expect(withTheme(city, 'emerald')).toBe(city);
  });

  it('puts every building in exactly one district', () => {
    const perDistrict = city.districts.map((d) => buildingsInDistrict(city, d.id));
    city.districts.forEach((d, i) => expect(perDistrict[i]).toHaveLength(d.buildingCount));
    expect(perDistrict.flat().map((b) => b.id).sort()).toEqual(city.buildings.map((b) => b.id).sort());
  });

  it('searches names, languages and topics, and sorts without dropping rows', () => {
    const [first] = city.buildings;
    expect(searchBuildings(city.buildings, first!.name.toUpperCase())).toContain(first);
    expect(searchBuildings(city.buildings, 'no-such-repository')).toEqual([]);
    expect(searchBuildings(city.buildings, '  ')).toBe(city.buildings);
    for (const sort of ['stars', 'updated', 'name', 'commits'] as const) {
      expect(sortBuildings(city.buildings, sort)).toHaveLength(city.buildings.length);
    }
  });

  it('reports commits as unknown rather than partial', () => {
    const [target] = city.buildings;
    const partial = {
      ...city,
      buildings: city.buildings.map((b) => (b === target ? { ...b, metrics: { ...b.metrics, commitCount: null } } : b)),
    };
    const row = summariseDistricts(partial).find((d) => d.district.id === target!.districtId);
    expect(row!.commits).toBeNull();
  });

  it('starts on the preset the renderer recommends', () => {
    for (const mobile of [true, false]) {
      for (let cores = 1; cores <= 16; cores += 1) {
        expect(initialQualityPreset(mobile, cores)).toBe(recommendQualityPreset(mobile, cores));
      }
    }
  });
});
