# Troubleshooting

## `/api/health` returns HTTP 503 (`degraded`)
`GITHUB_TOKEN` is not configured in `.env`. Without it, GitCity uses public GitHub REST endpoints (60 req/hr limit) and marks GraphQL-only metrics (contribution calendar, per-repo commits, PRs) as unavailable. Add a valid `GITHUB_TOKEN` and restart the server.

## `GITHUB_RATE_LIMITED` (HTTP 429)
Wait until the `rateLimitResetAt` timestamp returned in API metadata, or configure a `GITHUB_TOKEN` on the server (5,000 GraphQL points/hr).

## City renders in 2D instead of 3D
WebGL2 may be disabled or context was lost on the browser/GPU driver. GitCity automatically switches to the interactive 2D fallback (`CityCanvas2DFallback`). You can also toggle `2D / 3D` manually from the camera control cluster.

## Playwright tests fail to launch browser
Install Chromium for Playwright:

```bash
pnpm exec playwright install chromium
```

## Camera zooms too far in or controls feel locked
Use the **Fit City** (`Scan` icon) or **Reset Camera** (`RotateCcw`) buttons in the right-hand camera cluster, or click **City Overview** inside the contextual inspector. Switching themes preserves your camera pose cleanly.

## GitHub README image is missing
For a repository-hosted SVG, check that the workflow and the README both use `assets/gitcity-contribution.svg` on the default branch. Run **Update GitCity README SVG** from the Actions tab and check the job log. For a live image, enter a public HTTPS deployment URL in the export panel and verify the response using **Open Image URL**. See [GitHub Profile README Embedding](../README.md#github-profile-readme-embedding) for setup.
