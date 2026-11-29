import { describe, expect, it } from 'vitest';
import {
  GITCITY_README_END,
  GITCITY_README_START,
  buildCityDestinationUrl,
  buildGitCityEmbed,
  buildScheduledWorkflowYaml,
  renderContributionSkylineToGif,
  upsertGitCityReadmeBlock,
  validatePublicHttpsUrl,
  extractParkSpecFromDataset,
} from '../../packages/renderer-svg/src/index.js';
import { createDemoDataset } from '../../packages/data-normalizer/src/index.js';

describe('README embed, URL validation, and skyline GIF rendering', () => {
  it('validates public HTTPS URLs and rejects localhost, HTTP, and IP hosts', () => {
    expect(validatePublicHttpsUrl('https://gitcity.vercel.app/')).toBe('https://gitcity.vercel.app');
    expect(validatePublicHttpsUrl('http://gitcity.vercel.app')).toBeNull();
    expect(validatePublicHttpsUrl('https://localhost:8088')).toBeNull();
    expect(validatePublicHttpsUrl('https://127.0.0.1:8088')).toBeNull();
    expect(validatePublicHttpsUrl('')).toBeNull();
  });

  it('builds rolling city destination URLs by default and preserves explicit past years', () => {
    expect(
      buildCityDestinationUrl('https://gitcity.vercel.app/', 'LoganthP'),
    ).toBe('https://gitcity.vercel.app/city/LoganthP');

    expect(
      buildCityDestinationUrl('https://gitcity.vercel.app', 'LoganthP', {
        year: 2024,
        theme: 'sakura',
      }),
    ).toBe('https://gitcity.vercel.app/city/LoganthP?year=2024&theme=sakura');
  });

  it('generates separate imageSrc and clickable cityUrl across repo-svg, repo-gif, and live-svg', () => {
    const svgEmbed = buildGitCityEmbed({
      username: 'LoganthP',
      publicBaseUrl: 'https://gitcity.vercel.app',
      format: 'repo-svg',
      layout: 'skyline',
      theme: 'sakura',
      animation: 'wave',
      durationSec: 9,
      background: 'theme',
      width: 900,
      height: 560,
      labels: false,
      stats: true,
      branding: true,
    });
    expect(svgEmbed.imageSrc).toBe('./assets/gitcity-contribution.svg');
    expect(svgEmbed.cityUrl).toBe('https://gitcity.vercel.app/city/LoganthP?theme=sakura');
    expect(svgEmbed.markdown).toBe(
      '[![Explore LoganthP’s GitCity](./assets/gitcity-contribution.svg)](https://gitcity.vercel.app/city/LoganthP?theme=sakura)',
    );
    expect(svgEmbed.html).toContain('<a href="https://gitcity.vercel.app/city/LoganthP?theme=sakura">');
    expect(svgEmbed.html).toContain('<picture>');
    expect(svgEmbed.html).toContain('./assets/gitcity-contribution-dark.svg');
    expect(svgEmbed.html).toContain('./assets/gitcity-contribution-light.svg');
    expect(svgEmbed.html.trim().endsWith('</a>')).toBe(true);

    const gifEmbed = buildGitCityEmbed({
      username: 'LoganthP',
      publicBaseUrl: 'https://gitcity.vercel.app',
      format: 'repo-gif',
      layout: 'skyline',
      theme: 'github-dark',
      animation: 'wave',
      durationSec: 5.5,
      background: 'dark',
      width: 900,
      height: 500,
      labels: false,
      stats: true,
      branding: true,
    });
    expect(gifEmbed.imageSrc).toBe('./assets/gitcity-contribution.gif');
    expect(gifEmbed.markdown).toBe(
      '[![Explore LoganthP’s GitCity](./assets/gitcity-contribution.gif)](https://gitcity.vercel.app/city/LoganthP)',
    );

    const liveEmbed = buildGitCityEmbed({
      username: 'LoganthP',
      publicBaseUrl: 'https://gitcity.vercel.app',
      format: 'live-svg',
      layout: 'skyline',
      theme: 'auto',
      animation: 'wave',
      durationSec: 9,
      background: 'system',
      width: 900,
      height: 560,
      labels: false,
      stats: true,
      branding: true,
      year: 2025,
    });
    expect(liveEmbed.imageSrc).toContain('https://gitcity.vercel.app/api/svg/skyline?');
    expect(liveEmbed.imageSrc).toContain('year=2025');
    expect(liveEmbed.cityUrl).toBe('https://gitcity.vercel.app/city/LoganthP?year=2025');
    expect(liveEmbed.markdown).toBe(`[![Explore LoganthP’s GitCity](${liveEmbed.imageSrc})](${liveEmbed.cityUrl})`);
  });

  it('upserts the marked README block idempotently without modifying surrounding text', () => {
    const initial = upsertGitCityReadmeBlock(null, '[![Explore a’s GitCity](./assets/gitcity-contribution.svg)](https://example.com/city/a)');
    expect(initial.action).toBe('created');
    expect(initial.nextReadme).toContain(GITCITY_README_START);
    expect(initial.nextReadme).toContain(GITCITY_README_END);

    const existing = '# Hi there!\n\nIntro text.\n\nFooter line.\n';
    const inserted = upsertGitCityReadmeBlock(
      existing,
      '[![Explore a’s GitCity](./assets/gitcity-contribution.svg)](https://example.com/city/a)',
    );
    expect(inserted.action).toBe('inserted');
    expect(inserted.nextReadme).toContain('# Hi there!');
    expect(inserted.nextReadme).toContain('Footer line.');

    const updated = upsertGitCityReadmeBlock(
      inserted.nextReadme,
      '[![Explore a’s GitCity](./assets/gitcity-contribution.gif)](https://example.com/city/a)',
    );
    expect(updated.action).toBe('updated');
    expect(updated.nextReadme.match(/<!-- GITCITY:START -->/g)?.length).toBe(1);
    expect(updated.nextReadme.match(/<!-- GITCITY:END -->/g)?.length).toBe(1);
    expect(updated.nextReadme).toContain('./assets/gitcity-contribution.gif');
    expect(updated.nextReadme).not.toContain('./assets/gitcity-contribution.svg');
    expect(updated.nextReadme).toContain('# Hi there!');
    expect(updated.nextReadme).toContain('Footer line.');
  });

  it('builds scheduled 6-hourly workflows for both SVG bundles and GIFs', () => {
    const svgWf = buildScheduledWorkflowYaml({
      actionRef: 'LoganthP/gitcity@main',
      username: 'LoganthP',
      format: 'repo-svg',
      layout: 'skyline',
      theme: 'github-dark',
      animation: 'wave',
      background: 'theme',
      width: 900,
      height: 560,
      durationSec: 9,
      color: '#ff5500',
      labels: false,
      stats: true,
      branding: true,
      year: null,
    });
    expect(svgWf).toContain("cron: '17 */6 * * *'");
    expect(svgWf).toContain("format: 'animated-svg'");
    expect(svgWf).toContain("appearance_bundle: 'true'");
    expect(svgWf).toContain("color: '#ff5500'");
    expect(svgWf).toContain('git add -- assets/gitcity-contribution.svg assets/gitcity-contribution-light.svg assets/gitcity-contribution-dark.svg');

    const gifWf = buildScheduledWorkflowYaml({
      actionRef: 'LoganthP/gitcity@main',
      username: 'LoganthP',
      format: 'repo-gif',
      layout: 'skyline',
      theme: 'github-dark',
      animation: 'pulse',
      background: 'dark',
      width: 900,
      height: 500,
      durationSec: 5.5,
      labels: false,
      stats: true,
      branding: true,
      year: 2025,
    });
    expect(gifWf).toContain("format: 'gif'");
    expect(gifWf).not.toContain("appearance_bundle: 'true'");
    expect(gifWf).toContain("year: '2025'");
    expect(gifWf).toContain('git add -- assets/gitcity-contribution.gif');
  });

  it('renders a valid animated GIF89a image for skyline layout purely in Node', () => {
    const dataset = createDemoDataset();
    const spec = extractParkSpecFromDataset(dataset);
    const result = renderContributionSkylineToGif(spec, {
      width: 640,
      height: 360,
      themeId: 'github-dark',
      animationStyle: 'wave',
      fps: 8,
      durationSec: 3,
      accentColor: '#00cc88',
    });
    const header = Buffer.from(result.bytes.subarray(0, 6)).toString('ascii');
    expect(header).toBe('GIF89a');
    expect(result.frameCount).toBe(24);
    expect(result.bytes.length).toBeGreaterThan(2000);
  });
});
