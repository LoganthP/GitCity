import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { evaluateAchievements } from '../../packages/achievements/src/index.js';
import { buildTimeline, compareCities, generateCityModel } from '../../packages/city-engine/src/index.js';
import { createDemoDataset, normalizeGitHubFetchResult } from '../../packages/data-normalizer/src/index.js';
import { listThemes } from '../../packages/theme-sdk/src/index.js';
import { makeMockFetchResult } from '../fixtures/githubFixtures.js';

function createApiTestFixturePayload(username: string, themeId = 'emerald') {
  const dataset = normalizeGitHubFetchResult(makeMockFetchResult(username));
  const city = generateCityModel(dataset, { themeId });
  const achievements = evaluateAchievements(dataset);
  const timeline = buildTimeline(dataset, 2026);
  return { dataset, city, achievements, timeline };
}

async function use2DFallback(page: Page) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply(target, thisArg, args: [string, ...unknown[]]) {
        if (typeof args[0] === 'string' && args[0].startsWith('webgl')) return null;
        return Reflect.apply(target, thisArg, args);
      },
    });
  });
}

test.describe('GitCity End-to-End Experience', () => {
  test.beforeEach(async ({ page }) => {
    // Intercept /api/* with deterministic fixture payloads so E2E runs repeatably without hitting GitHub rate limits
    await page.route('**/api/v1/demo**', async (route) => {
      const url = new URL(route.request().url());
      const theme = url.searchParams.get('theme') ?? 'emerald';
      const dataset = createDemoDataset();
      const city = generateCityModel(dataset, { themeId: theme });
      const achievements = evaluateAchievements(dataset);
      const timeline = buildTimeline(dataset, 2026);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { city, achievements, timeline },
          meta: {
            requestId: 'e2e-demo',
            dataSource: 'demo',
            fetchedAt: dataset.fetchedAt,
            cached: false,
            stale: false,
          },
        }),
      });
    });

    await page.route('**/api/v1/city/**', async (route) => {
      const url = new URL(route.request().url());
      const username = decodeURIComponent(url.pathname.split('/').pop() ?? 'octocat');
      if (username === 'apierror503') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            data: null,
            meta: { requestId: 'e2e-err', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
            error: { code: 'GITHUB_API_UNAVAILABLE', message: 'Upstream GitHub unavailable in test.' },
          }),
        });
        return;
      }
      const theme = url.searchParams.get('theme') ?? 'emerald';
      const { city } = createApiTestFixturePayload(username, theme);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: city,
          meta: {
            requestId: 'e2e-city',
            dataSource: 'github_graphql',
            fetchedAt: city.fetchedAt,
            cached: false,
            stale: false,
          },
        }),
      });
    });

    await page.route('**/api/v1/timeline/**', async (route) => {
      const url = new URL(route.request().url());
      const username = decodeURIComponent(url.pathname.split('/').pop() ?? 'octocat');
      const { timeline } = createApiTestFixturePayload(username);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: timeline,
          meta: { requestId: 'e2e-tl', dataSource: 'github_graphql', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/achievements/**', async (route) => {
      const url = new URL(route.request().url());
      const username = decodeURIComponent(url.pathname.split('/').pop() ?? 'octocat');
      const { achievements } = createApiTestFixturePayload(username);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: achievements,
          meta: { requestId: 'e2e-ach', dataSource: 'github_graphql', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/compare**', async (route) => {
      const url = new URL(route.request().url());
      const left = url.searchParams.get('left') ?? 'octocat';
      const right = url.searchParams.get('right') ?? 'gaearon';
      const theme = url.searchParams.get('theme') ?? 'emerald';
      const leftDs = normalizeGitHubFetchResult(makeMockFetchResult(left));
      const rightDs = normalizeGitHubFetchResult(makeMockFetchResult(right));
      const cmp = compareCities(leftDs, rightDs, { themeId: theme });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: cmp,
          meta: { requestId: 'e2e-cmp', dataSource: 'github_graphql', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/themes', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: listThemes(),
          meta: { requestId: 'e2e-themes', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/config', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            version: '1.0.0',
            publicAppUrl: null,
            defaultTheme: 'emerald',
            githubConfigured: true,
            githubAppConfigured: false,
            githubAppSlug: null,
          },
          meta: { requestId: 'e2e-cfg', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/github/profile-repo', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            configured: false,
            connected: false,
            user: null,
            repository: null,
            installAppUrl: null,
          },
          meta: { requestId: 'e2e-gh-repo', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });
  });

  test('loads landing page, passes Axe accessibility audit, and navigates to generated city', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Every Commit Builds Your World.' })).toBeVisible();

    // Let the opening animation finish, so the audit sees the page as it rests.
    await page.waitForFunction(() =>
      document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity),
    );
    const axeResults = await new AxeBuilder({ page }).analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    const input = page.getByLabel('GitHub username or profile URL');
    await input.fill('https://github.com/octocat');
    await page.getByRole('button', { name: 'Generate My City' }).click();

    await expect(page).toHaveURL(/\/city\/octocat/);
    await expect(page.getByTestId('floating-profile-card')).toContainText('@octocat');
  });

  test('plays the opening on scroll and keeps the landing page usable without motion', async ({ page, isMobile }) => {
    test.skip(isMobile, 'The pinned opening is for wide screens.');
    await page.goto('/');
    const form = page.getByLabel('GitHub username or profile URL');
    await expect(form).toBeVisible();
    await page.mouse.wheel(0, 1100);
    await expect(page.getByText('Push code. Watch it rise.')).toHaveCSS('visibility', 'visible');

    // The reel's middle picture is the theme a new city opens with
    await page.getByRole('link', { name: 'Themes', exact: true }).click();
    await page.getByRole('button', { name: 'Next theme' }).click();
    await expect(page.getByRole('button', { name: 'Sakura Village' })).toHaveAttribute('aria-pressed', 'true');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await form.fill('octocat');
    await page.getByRole('button', { name: 'Generate My City' }).click();
    await expect(page).toHaveURL(/\/city\/octocat/);
  });

  test('switches the city from 3D to 2D', async ({ page }) => {
    // Keep software WebGL startup separate from the 2D interaction checks.
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
    await page.goto('/city/octocat?theme=sakura');
    await expect(page.getByTestId('floating-profile-card')).toBeVisible({ timeout: 40_000 });
    await page.getByRole('button', { name: 'Switch to 2D renderer' }).click();
    await expect(page.getByTestId('city-2d-fallback')).toBeVisible({ timeout: 20_000 });
  });

  test('supports 2D fallback, building selection, theme switching, timeline, achievements, compare, and exports', async ({ page }) => {
    await use2DFallback(page);
    await page.goto('/city/octocat?theme=sakura');
    await expect(page.getByTestId('floating-profile-card')).toBeVisible();
    await expect(page.getByTestId('city-2d-fallback')).toBeVisible();

    await page.getByRole('button', { name: 'Districts' }).click();
    await expect(page.getByTestId('districts-panel')).toBeVisible();
    await page.getByTestId('districts-panel').getByRole('button', { name: /aurora-ts/i }).click();
    await expect(page.getByTestId('contextual-inspector')).toContainText('aurora-ts');

    // Switch theme
    await page.getByLabel('City theme').selectOption('neon');
    await expect(page).toHaveURL(/theme=neon/);

    // Timeline playback panel
    await page.getByRole('button', { name: 'Timeline' }).click();
    await expect(page.getByTestId('timeline-panel')).toBeVisible();

    // Achievements panel
    await page.getByRole('button', { name: 'Milestones' }).click();
    await expect(page.getByTestId('achievements-panel')).toContainText('First Foundation');

    // Compare panel
    await page.getByRole('button', { name: 'Compare' }).click();
    await page.getByLabel('Second GitHub username for comparison').fill('gaearon');
    await page.getByRole('button', { name: 'Compare Cities' }).click();
    await expect(page.getByTestId('compare-panel')).toContainText('@gaearon');

    // Export panel & Contribution Park Embed Studio + README Markdown
    await page.getByRole('navigation', { name: 'City explorer modules' }).getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByTestId('export-panel')).toBeVisible();
    await expect(page.getByTestId('park-live-preview')).toBeVisible();
    await expect(page.getByTestId('park-markdown-snippet')).toContainText('./assets/gitcity-contribution.svg');
    await page.getByLabel('Public GitCity URL').fill('https://gitcity.example.com');
    await expect(page.getByTestId('park-markdown-snippet')).toContainText('https://gitcity.example.com/city/octocat');
    await expect(page.getByTestId('readme-markdown-snippet')).toContainText('/api/svg?username=octocat');

    const parkPreview = page.getByTestId('park-live-preview');
    const original = await parkPreview.getAttribute('src');
    await page.getByLabel('Park embed theme').selectOption('sakura');
    await expect(parkPreview).not.toHaveAttribute('src', original!);
    const previewSvg = await parkPreview.evaluate(async (img: HTMLImageElement) => (await fetch(img.src)).text());
    await expect(page.getByLabel('GitHub Actions workflow')).toContainText("theme: 'sakura'");
    await expect(page.getByLabel('Local export commands', { exact: true })).toContainText('--theme sakura');
    const [parkAnimDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Animated SVG', exact: true }).click(),
    ]);
    expect(parkAnimDownload.suggestedFilename()).toContain('-animated.svg');
    expect(await readFile(await parkAnimDownload.path(), 'utf8')).toBe(previewSvg);

    await page.getByRole('slider', { name: /animation duration/i }).fill('3');
    const [parkGif] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download GIF', exact: true }).click(),
    ]);
    const gifHeader = (await readFile(await parkGif.path())).subarray(0, 6).toString('ascii');
    expect(gifHeader).toBe('GIF89a');
    await page.getByRole('button', { name: 'Reset to original' }).click();
    await expect(page.getByLabel('Park embed theme')).toHaveValue('github-dark');

    // Switch to Full City & 3D Exports tab and test SVG export
    await page.getByRole('button', { name: 'Full City & 3D Exports' }).click();
    const [svgDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export SVG' }).click(),
    ]);
    expect(svgDownload.suggestedFilename()).toContain('.svg');
  });

  test('supports camera controls, animation center, hide UI mode, and responsive mobile controls', async ({ page }) => {
    await use2DFallback(page);
    await page.goto('/demo');
    await expect(page.getByTestId('floating-profile-card')).toContainText('DEMO');
    await expect(page.getByTestId('city-2d-fallback')).toBeVisible();

    // Camera controls: zoom in, zoom out, fit city, reset, ortho toggle
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
    await page.getByRole('button', { name: 'Fit entire city' }).click();
    const projection = page.getByRole('button', { name: 'Toggle orthographic projection' });
    await projection.click();
    await expect(projection).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Reset camera' }).click();
    await expect(projection).toHaveAttribute('aria-pressed', 'false');

    // Every camera mode reports itself as the active one
    for (const mode of ['Perspective view', 'Top-down map view', 'Cinematic flyover mode', 'First-person walk mode (WASD)', 'Isometric view']) {
      await page.getByRole('button', { name: mode }).click();
      await expect(page.getByRole('button', { name: mode })).toHaveAttribute('aria-pressed', 'true');
    }

    // Labels appear when the dock is expanded, and every quality preset can be chosen
    await page.getByRole('button', { name: 'Show control labels' }).click();
    await expect(page.getByTestId('control-dock')).toContainText('Fit entire city');
    await page.getByRole('button', { name: 'Collapse control labels' }).click();
    await page.getByRole('button', { name: 'Rendering quality', exact: true }).click();
    for (const preset of ['Battery saver', 'Low', 'Balanced', 'High', 'Ultra', 'Low']) {
      await page.getByRole('radio', { name: preset, exact: true }).click();
      await expect(page.getByRole('radio', { name: preset, exact: true })).toHaveAttribute('aria-checked', 'true');
    }
    await page.getByRole('button', { name: 'Close rendering quality' }).click();

    // Open Animation & Day/Night Control Center
    await page.getByRole('button', { name: 'Animation controls', exact: true }).click();
    await expect(page.getByTestId('animation-control-center')).toContainText('Vehicles');
    await page.getByRole('button', { name: 'Day and night controls' }).click();
    await expect(page.getByTestId('animation-control-center')).toBeVisible();
    await page.getByRole('button', { name: 'Sunset' }).click();
    await page.getByRole('button', { name: 'Close animation controls' }).click();

    // Hide UI & Restore UI
    const hideUiBtn = page.getByRole('button', { name: 'Hide interface for screenshot mode' });
    if (await hideUiBtn.isVisible()) {
      await hideUiBtn.click();
      await expect(page.getByTestId('restore-ui-bar')).toBeVisible();
      await page.getByRole('button', { name: 'Restore interface controls' }).click();
      await expect(page.getByTestId('floating-profile-card')).toBeVisible();
    }
  });

  test('keeps the 3D city when the rendering quality changes', async ({ page, isMobile }) => {
    test.skip(isMobile, 'One real WebGL run is enough.');
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }));
    await page.goto('/demo');
    await expect(page.getByTestId('scene-progress')).toBeHidden({ timeout: 40_000 });
    await page.getByRole('button', { name: 'Rendering quality', exact: true }).click();
    for (const preset of ['Battery saver', 'Low']) {
      await page.getByRole('radio', { name: preset, exact: true }).click();
      await page.waitForTimeout(1500); // a lost context would be reported by now
      await expect(page.getByTestId('city-2d-fallback')).toBeHidden({ timeout: 20_000 });
      await expect(page.locator('canvas')).toBeVisible();
    }
  });

  test('lists every repository of a district and opens each one', async ({ page }) => {
    const base = normalizeGitHubFetchResult(makeMockFetchResult('manyrepos'));
    const template = base.repositories[0]!;
    const names = [
      ...Array.from({ length: 29 }, (_, i) => ({ name: `ts-repo-${i + 1}`, language: 'TypeScript' })),
      ...Array.from({ length: 10 }, (_, i) => ({ name: `py-repo-${i + 1}`, language: 'Python' })),
    ];
    const city = generateCityModel(
      {
        ...base,
        repositories: names.map(({ name, language }) => ({
          ...template,
          id: name,
          name,
          nameWithOwner: `manyrepos/${name}`,
          primaryLanguage: language,
          topics: [],
        })),
      },
      { themeId: 'emerald' },
    );
    let cityRequests = 0;
    await use2DFallback(page);
    await page.route('**/api/v1/city/manyrepos**', async (route) => {
      cityRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: city,
          meta: { requestId: 'e2e-many', dataSource: 'github_graphql', fetchedAt: city.fetchedAt, cached: false, stale: false },
        }),
      });
    });

    await page.goto('/city/manyrepos');
    await page.getByRole('button', { name: 'Districts' }).click();
    const panel = page.getByTestId('districts-panel');
    const rows = panel.getByTestId('repo-list').getByRole('listitem');
    await expect(rows).toHaveCount(39);

    await panel.getByRole('button', { name: /TypeScript Quarter/ }).click();
    await expect(panel.getByTestId('repo-count')).toHaveText('29 repositories');
    await expect(rows).toHaveCount(29);
    for (let i = 1; i <= 29; i += 1) {
      const row = panel.locator(`[data-repo="ts-repo-${i}"]`);
      await row.click();
      await expect(row).toHaveAttribute('aria-current', 'true');
      await expect(page.getByTestId('contextual-inspector').getByRole('heading', { level: 2 })).toHaveText(`ts-repo-${i}`);
    }

    // Search stays inside the district, counts its matches and explains an empty result
    await panel.getByLabel('Search repositories in city').fill('ts-repo-2');
    await expect(panel.getByTestId('repo-count')).toHaveText('11 matches in 29 repositories');
    await panel.getByLabel('Search repositories in city').fill('py-repo');
    await expect(panel).toContainText('Nothing matches');
    await panel.getByRole('button', { name: 'Search the whole city' }).click();
    await expect(rows).toHaveCount(10);

    // Back to the city
    await panel.locator('[data-repo="py-repo-1"]').click();
    await panel.getByRole('button', { name: 'Back to all districts' }).click();
    await expect(page.getByTestId('contextual-inspector')).toBeHidden();
    await expect(rows).toHaveCount(39);

    // Changing the theme reuses the city in memory
    await page.getByLabel('City theme').selectOption('neon');
    await expect(page).toHaveURL(/theme=neon/);
    await page.waitForTimeout(500);
    expect(cityRequests).toBe(1);
  });

  test('shows analytics without covering the dock or the module bar', async ({ page, isMobile }) => {
    await use2DFallback(page);
    await page.goto('/city/octocat');
    const modules = page.getByRole('navigation', { name: 'City explorer modules' });
    await modules.getByRole('button', { name: 'Analytics' }).click();
    await expect(page.getByTestId('analytics-drawer')).toContainText('Compare districts');
    await page.getByRole('radio', { name: 'Commits' }).click();
    const panel = (await page.getByTestId('analytics-drawer').boundingBox())!;
    const bar = (await modules.boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(bar.y + 1);
    if (isMobile) {
      await expect(page.getByTestId('control-dock')).toBeHidden();
    } else {
      const dock = (await page.getByTestId('control-dock').boundingBox())!;
      expect(dock.y + dock.height).toBeLessThanOrEqual(bar.y + 1);
      expect(panel.x + panel.width).toBeLessThanOrEqual(dock.x);
    }
  });

  test('recovers gracefully from API failures and supports direct demo navigation', async ({ page }) => {
    await page.goto('/city/apierror503');
    await expect(page.getByTestId('city-error-state')).toBeVisible();
    await page.getByRole('link', { name: 'Open Demonstration Mode' }).click();
    await expect(page).toHaveURL('/demo');
    await expect(page.getByTestId('floating-profile-card')).toContainText('DEMO');
  });

  test('supports Add to GitHub Profile preview, commit, PR fallback, missing repo, and GIF workflow', async ({ page }) => {
    let repoScenario: 'ready' | 'missing' | 'no-push' | 'protected' = 'ready';

    await use2DFallback(page);
    await page.route('**/api/v1/github/profile-repo', async (route) => {
      const repoPayload =
        repoScenario === 'missing'
          ? {
              exists: false,
              owner: 'octocat',
              repo: 'octocat',
              fullName: 'octocat/octocat',
              defaultBranch: 'main',
              isPrivate: false,
              canPush: false,
              htmlUrl: 'https://github.com/octocat/octocat',
              profileUrl: 'https://github.com/octocat',
              createRepoUrl: 'https://github.com/new?name=octocat',
              installAppUrl: 'https://github.com/apps/gitcity/installations/new',
              workflowExists: false,
            }
          : {
              exists: true,
              owner: 'octocat',
              repo: 'octocat',
              fullName: 'octocat/octocat',
              defaultBranch: 'main',
              isPrivate: false,
              canPush: repoScenario !== 'no-push',
              htmlUrl: 'https://github.com/octocat/octocat',
              profileUrl: 'https://github.com/octocat',
              createRepoUrl: 'https://github.com/new?name=octocat',
              installAppUrl: 'https://github.com/apps/gitcity/installations/new',
              workflowExists: false,
            };

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            configured: true,
            connected: true,
            user: { login: 'octocat', name: 'The Octocat', avatarUrl: '', htmlUrl: 'https://github.com/octocat' },
            repository: repoPayload,
            installAppUrl: 'https://github.com/apps/gitcity/installations/new',
          },
          meta: { requestId: 'e2e-gh-repo', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/github/publish/preview', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            repository: {
              fullName: 'octocat/octocat',
              defaultBranch: 'main',
              isPrivate: false,
              htmlUrl: 'https://github.com/octocat/octocat',
              profileUrl: 'https://github.com/octocat',
              workflowExists: false,
            },
            imageSrc: './assets/gitcity-contribution.gif',
            cityUrl: 'https://gitcity.example.com/city/octocat',
            markdown: '[![Explore octocat’s GitCity](./assets/gitcity-contribution.gif)](https://gitcity.example.com/city/octocat)',
            assetPaths: ['assets/gitcity-contribution.gif'],
            workflowPath: '.github/workflows/gitcity.yml',
            workflowYaml: 'name: Update GitCity',
            readmeAction: 'inserted',
            existingReadme: '# Hello',
            updatedReadme: '# Hello\n<!-- GITCITY:START -->\n[![Explore octocat’s GitCity](./assets/gitcity-contribution.gif)](https://gitcity.example.com/city/octocat)\n<!-- GITCITY:END -->',
            filesToWrite: ['assets/gitcity-contribution.gif', 'README.md', '.github/workflows/gitcity.yml'],
          },
          meta: { requestId: 'e2e-preview', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.route('**/api/v1/github/publish/commit', async (route) => {
      const payload = JSON.parse(route.request().postData() || '{}') as { commitMode?: string };
      if (repoScenario === 'protected' && payload.commitMode !== 'pull_request') {
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            data: null,
            meta: { requestId: 'e2e-prot', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
            error: {
              code: 'BRANCH_PROTECTED',
              message: 'Direct commits to main are blocked. Open a Pull Request instead.',
              details: { canOpenPullRequest: true },
            },
          }),
        });
        return;
      }

      const isPr = payload.commitMode === 'pull_request';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            mode: isPr ? 'pull_request' : 'direct',
            repository: 'octocat/octocat',
            branch: isPr ? 'gitcity/profile-readme-1' : 'main',
            commitSha: 'abc1234',
            commitUrl: 'https://github.com/octocat/octocat/commit/abc1234',
            prUrl: isPr ? 'https://github.com/octocat/octocat/pull/12' : null,
            prNumber: isPr ? 12 : null,
            profileUrl: 'https://github.com/octocat',
            updatedPaths: ['assets/gitcity-contribution.gif', 'README.md', '.github/workflows/gitcity.yml'],
            imageSrc: './assets/gitcity-contribution.gif',
            cityUrl: 'https://gitcity.example.com/city/octocat',
            markdown: '[![Explore octocat’s GitCity](./assets/gitcity-contribution.gif)](https://gitcity.example.com/city/octocat)',
            readmeAction: 'inserted',
          },
          meta: { requestId: 'e2e-commit', dataSource: 'server', fetchedAt: new Date().toISOString(), cached: false, stale: false },
        }),
      });
    });

    await page.goto('/city/octocat');
    await page.getByRole('navigation', { name: 'City explorer modules' }).getByRole('button', { name: 'Export', exact: true }).click();

    // Prompts for Public GitCity URL when running on localhost
    await expect(page.getByTestId('public-url-required-notice')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to GitHub Profile', exact: true })).toBeDisabled();

    // Enter valid public HTTPS URL & select Repository GIF
    await page.getByLabel('Image source').selectOption('repo-gif');
    await page.getByLabel('Public GitCity URL').fill('https://gitcity.example.com');
    await expect(page.getByTestId('park-markdown-snippet')).toContainText(
      '[![Explore octocat’s GitCity](./assets/gitcity-contribution.gif)](https://gitcity.example.com/city/octocat)',
    );
    await expect(page.getByLabel('GitHub Actions workflow')).toContainText("format: 'gif'");

    // Preview + atomic commit flow
    await page.getByRole('button', { name: 'Preview Repository Changes' }).click();
    await expect(page.getByTestId('github-publish-preview')).toContainText('assets/gitcity-contribution.gif');

    await page.getByRole('button', { name: 'Add to GitHub Profile', exact: true }).click();
    await expect(page.getByTestId('github-publish-success')).toBeVisible();
    await expect(page.getByRole('link', { name: 'View GitHub Profile' })).toHaveAttribute('href', 'https://github.com/octocat');
    await expect(page.getByRole('link', { name: 'Open Interactive GitCity' })).toHaveAttribute('href', 'https://gitcity.example.com/city/octocat');

    // Branch protection -> offers Pull Request fallback
    repoScenario = 'protected';
    await page.getByRole('button', { name: 'Add to GitHub Profile', exact: true }).click();
    await expect(page.getByTestId('github-publish-error')).toBeVisible();
    await page.getByRole('button', { name: 'Create Pull Request Instead' }).click();
    await expect(page.getByTestId('github-publish-success')).toContainText('Pull Request #12');

    // Insufficient permissions
    repoScenario = 'no-push';
    await page.getByRole('button', { name: 'Disconnect' }).isVisible();
    await page.reload();
    await page.getByRole('navigation', { name: 'City explorer modules' }).getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByTestId('insufficient-permissions-card')).toBeVisible();

    // Missing profile repo fallback
    repoScenario = 'missing';
    await page.reload();
    await page.getByRole('navigation', { name: 'City explorer modules' }).getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByTestId('profile-repo-missing-card')).toBeVisible();
    await expect(page.getByRole('link', { name: /Create octocat\/octocat on GitHub/i })).toBeVisible();
  });
});
