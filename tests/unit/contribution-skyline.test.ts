import { describe, expect, it } from 'vitest';
import { createDemoDataset } from '../../packages/data-normalizer/src/index.js';
import {
  computeSkylineStats,
  extractParkSpecFromDataset,
  renderContributionSkylineToSvg,
} from '../../packages/renderer-svg/src/index.js';
import type { CalendarParkTile } from '../../packages/shared-types/src/index.js';

function tile(date: string, count: number, weekIndex: number, weekday: number): CalendarParkTile {
  return {
    date,
    count,
    level: count === 0 ? 'NONE' : count > 8 ? 'FOURTH_QUARTILE' : 'FIRST_QUARTILE',
    weekIndex,
    weekday,
    position: { x: weekIndex, z: weekday },
    height: 1,
    hasMonument: false,
    hasGarden: false,
  };
}

describe('Contribution skyline SVG', () => {
  it('computes totals, best day, average and dated streaks', () => {
    const stats = computeSkylineStats([
      tile('2026-11-22', 1, 0, 0),
      tile('2026-11-23', 3, 0, 1),
      tile('2026-11-24', 0, 0, 2),
      tile('2026-11-25', 9, 0, 3),
      tile('2026-11-26', 2, 0, 4),
      tile('2026-11-27', 1, 0, 5),
      tile('2026-11-28', 0, 0, 6),
    ]);
    expect(stats.total).toBe(16);
    expect(stats.bestCount).toBe(9);
    expect(stats.bestDate).toBe('2026-11-25');
    expect(stats.longest).toEqual({ days: 3, start: '2026-11-25', end: '2026-11-27' });
    // Today has no contributions yet, so the current streak ends yesterday.
    expect(stats.current).toEqual({ days: 3, start: '2026-11-25', end: '2026-11-27' });
    expect(stats.average).toBeCloseTo(16 / 7);
  });

  it('renders an escaped, script-free, linked and themed SVG', () => {
    const spec = extractParkSpecFromDataset(createDemoDataset());
    const svg = renderContributionSkylineToSvg(
      { ...spec, username: 'a<b>' },
      { linkUrl: 'https://gitcity.example.app/city/demo', theme: 'auto' },
    );
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('@a&lt;b&gt;');
    expect(svg).toContain('prefers-color-scheme: dark');
    expect(svg).toContain('href="https://gitcity.example.app/city/demo"');
    expect(svg).not.toContain('<script');
    expect(svg.match(/<polygon/g)?.length).toBe(spec.tiles.length * 3);
  });

  it('ignores non-http link URLs', () => {
    const spec = extractParkSpecFromDataset(createDemoDataset());
    const svg = renderContributionSkylineToSvg(spec, { linkUrl: 'javascript:alert(1)' });
    expect(svg).not.toContain('javascript:');
  });
});
