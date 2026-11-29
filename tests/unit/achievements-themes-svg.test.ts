import { describe, expect, it } from 'vitest';
import { evaluateAchievements } from '../../packages/achievements/src/index.js';
import { generateCityModel } from '../../packages/city-engine/src/index.js';
import {
  calculateContributionStreaks,
  normalizeGitHubFetchResult,
} from '../../packages/data-normalizer/src/index.js';
import { escapeXml, renderCityToSvg } from '../../packages/renderer-svg/src/index.js';
import { GitHubUsernameSchema } from '../../packages/shared-types/src/index.js';
import { listThemes, validateThemeManifest } from '../../packages/theme-sdk/src/index.js';
import { makeMockFetchResult } from '../fixtures/githubFixtures.js';

describe('Achievements, Streaks, Theme SDK, SVG Escaping & Input Validation', () => {
  it('calculates longest and current contribution streaks accurately', () => {
    const streaks = calculateContributionStreaks([
      { date: '2026-11-23', contributionCount: 2, level: 'FIRST_QUARTILE', weekday: 1, weekIndex: 0 },
      { date: '2026-11-24', contributionCount: 5, level: 'SECOND_QUARTILE', weekday: 2, weekIndex: 0 },
      { date: '2026-11-25', contributionCount: 1, level: 'FIRST_QUARTILE', weekday: 3, weekIndex: 0 },
      { date: '2026-11-26', contributionCount: 0, level: 'NONE', weekday: 4, weekIndex: 0 },
      { date: '2026-11-27', contributionCount: 3, level: 'FIRST_QUARTILE', weekday: 5, weekIndex: 0 },
      { date: '2026-11-28', contributionCount: 4, level: 'SECOND_QUARTILE', weekday: 6, weekIndex: 0 },
    ]);

    expect(streaks.longestStreak).toBe(3);
    expect(streaks.currentStreak).toBe(2);
    expect(streaks.activeDays).toBe(5);
  });

  it('evaluates achievements transparently and handles unavailable REST metrics', () => {
    const dataset = normalizeGitHubFetchResult(makeMockFetchResult('testdev'));
    const achs = evaluateAchievements(dataset);

    const firstFoundation = achs.find((a) => a.id === 'first-foundation')!;
    const risingStar = achs.find((a) => a.id === 'rising-star')!;
    const polyglot = achs.find((a) => a.id === 'polyglot')!;
    const mega = achs.find((a) => a.id === 'megacity')!;

    expect(firstFoundation.unlocked).toBe(true);
    expect(risingStar.unlocked).toBe(true);
    expect(polyglot.unlocked).toBe(true);
    expect(mega.unlocked).toBe(false);
    expect(mega.progressPercent).toBe(5);

    // Partial REST mode should mark calendar-dependent metrics unavailable (null), not 0
    const restDataset = normalizeGitHubFetchResult({
      mode: 'rest_partial',
      user: null,
      restUser: {
        login: 'restuser',
        name: null,
        avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
        bio: null,
        company: null,
        location: null,
        blog: null,
        html_url: 'https://github.com/restuser',
        created_at: '2022-01-01T00:00:00Z',
        updated_at: null,
        followers: 1,
        following: 1,
        public_repos: 2,
      },
      repositories: [],
      restRepositories: [],
      repositoriesTruncated: false,
      year: null,
      fetchedAt: '2026-11-28T00:00:00Z',
      cached: false,
      stale: false,
      rateLimitRemaining: 50,
      rateLimitResetAt: null,
      notes: [],
    });
    const restAchs = evaluateAchievements(restDataset);
    const marathon = restAchs.find((a) => a.id === 'code-marathon')!;
    expect(marathon.currentValue).toBeNull();
    expect(marathon.unlocked).toBe(false);
  });

  it('validates built-in themes and rejects unsafe asset traversal paths', () => {
    const themes = listThemes();
    expect(themes).toHaveLength(10);
    for (const theme of themes) {
      expect(validateThemeManifest(theme).valid).toBe(true);
    }

    const base = structuredClone(themes[0]!);
    const malicious = {
      ...base,
      assets: [{ id: 'bad', path: '../../etc/passwd.glb', maxBytes: 1024 }],
    };
    expect(validateThemeManifest(malicious).valid).toBe(false);
  });

  it('escapes XML/XSS characters in SVG output and omits scripts', () => {
    expect(escapeXml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
    );

    const raw = makeMockFetchResult('testdev');
    raw.repositories[0]!.name = 'repo<script>alert(1)</script>';
    const dataset = normalizeGitHubFetchResult(raw);
    const city = generateCityModel(dataset);
    const svg = renderCityToSvg(city, { themeId: 'blueprint', showStats: true });

    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('validates GitHub usernames strictly', () => {
    expect(GitHubUsernameSchema.safeParse('octocat').success).toBe(true);
    expect(GitHubUsernameSchema.safeParse('john-doe-99').success).toBe(true);
    expect(GitHubUsernameSchema.safeParse('-invalid').success).toBe(false);
    expect(GitHubUsernameSchema.safeParse('bad--dash').success).toBe(false);
    expect(GitHubUsernameSchema.safeParse('bad/slash').success).toBe(false);
  });
});
