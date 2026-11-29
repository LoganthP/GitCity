<div align="center">

# GitCity — GitHub Contribution Universe

**Every Commit Builds Your World.**

Transform real GitHub repositories, programming languages, stars, forks, and contribution calendars into an interactive, procedurally generated 3D virtual city — explorable in the browser, exportable to SVG/PNG/JSON/GLB/WebM, and embeddable in your GitHub profile README.

</div>

---

## Features

- **Real GitHub API Integration**: Queries GitHub GraphQL (with cursor-based pagination, rate-limit backoff, ETag/HTTP caching, and request deduplication) and gracefully degrades to public REST fallback when `GITHUB_TOKEN` is unconfigured.
- **Deterministic Procedural City Engine**: Framework-independent engine (`@gitcity/city-engine`) converting repositories into collision-free buildings, technology districts, rooftop star monuments, fork satellites, PR construction cranes, issue pylons, streak energy towers, and an interactive Contribution Calendar Park.
- **Interactive 3D & 2D Fallback Explorer**: WebGL2 / Three.js / React Three Fiber canvas with `InstancedMesh` batching, on-demand idle rendering, perspective/orthographic/isometric/top-down/cinematic flyover/first-person controls, and automatic interactive 2D fallback when WebGL is unavailable.
- **10 Built-in Architectural Themes + Theme SDK**: `emerald`, `sakura`, `neon`, `voxel`, `cosmic`, `medieval`, `tropical`, `winter`, `minimalist`, and `blueprint` — extensible with Zod-validated JSON manifests (`themes/_template/theme.json`).
- **Time Travel & City Comparison**: Reconstructed historical timeline from repository creation dates and contribution records, plus side-by-side city comparison with aligned metric definitions.
- **GitHub README Integration**: Server-rendered, GitHub-proxy-safe SVG endpoint (`/api/svg`) and a reusable composite GitHub Action (`action.yml`) for scheduled profile updates.
- **Standalone CLI**: `gitcity generate`, `gitcity export`, `gitcity themes list`, and `gitcity validate-theme`.

## Technology Stack

- **Frontend**: React 19, Vite, TypeScript (strict), Tailwind CSS v4, Framer Motion, Zustand, TanStack Query, React Router, Recharts, Zod
- **3D & 2D Graphics**: Three.js, React Three Fiber, React Three Drei, `InstancedMesh`, WebGL2, procedural SVG (`@gitcity/renderer-svg`)
- **Backend**: Node.js LTS, TypeScript, Hono, Octokit, GitHub GraphQL & REST APIs, optional Neon PostgreSQL (`@neondatabase/serverless` + Drizzle ORM)
- **Testing & QA**: Vitest, Playwright, Axe accessibility checks, GitHub Actions CI

## Architecture

```mermaid
flowchart LR
  User["GitHub Username / URL"] --> Web["React + Three.js Explorer"]
  Web --> API["Hono API Gateway (/api/v1/*, /api/svg)"]
  API --> GH["GitHub Client (GraphQL + REST Fallback)"]
  GH --> Norm["Data Normalizer"]
  Norm --> Engine["Procedural City Engine"]
  Engine --> R3D["3D Instanced Renderer"]
  Engine --> RSVG["Shared SVG / 2D Renderer"]
  Engine --> Ach["GitCity Achievement Engine"]
  API -. Optional .-> Neon["Neon PostgreSQL"]
```

## Quick Start

### Prerequisites

- Node.js `>= 20` (tested on Node 22 / 24)
- `pnpm` (`corepack enable pnpm`)
- Optional: a GitHub Personal Access Token (`GITHUB_TOKEN`, public read-only scope) for GraphQL contribution calendars and per-repository default-branch commit counts

### Local Development

**macOS / Linux:**

```bash
pnpm install
cp .env.example .env
# Optionally set GITHUB_TOKEN in .env
pnpm dev
```

**Windows PowerShell:**

```powershell
pnpm install
Copy-Item .env.example .env
# Optionally set GITHUB_TOKEN in .env
pnpm dev
```

Frontend runs at `http://localhost:5173` and proxies `/api/*` to the Hono server on `http://localhost:8080`.

### Validation Commands

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

## GitHub Profile README Embedding

Open **Export → Animated Contribution Park** to preview the original GitHub Dark skyline or the classic Contribution Park. Choose a theme, custom accent, background, animation, dimensions, and overlays. **Reset to original** restores the default skyline. Animated SVG, static SVG, GIF, and PNG downloads use the selected layout and settings.

Every profile embed keeps two separate values:
- `imageSrc`: `./assets/gitcity-contribution.svg`, `./assets/gitcity-contribution.gif`, or your deployed Live SVG endpoint.
- `cityUrl`: Your validated public HTTPS GitCity URL for the exported user (for example `https://YOUR-DEPLOYED-GITCITY.vercel.app/city/LoganthP`).

### Add to GitHub Profile (One-Click GitHub App Publishing)

1. Choose **Animated SVG (Repository bundle)**, **Animated GIF (Repository asset)**, or **Live SVG from deployed GitCity**.
2. Enter your **Public GitCity URL** (required when running on `localhost` so clicking the animation on GitHub opens your interactive city).
3. Click **Connect GitHub to Publish** to authenticate with the repository-scoped GitHub App.
4. Click **Preview Repository Changes** to inspect your `<username>/<username>` repository, default branch, asset paths, and marked `README.md` update (`<!-- GITCITY:START --> ... <!-- GITCITY:END -->`).
5. Click **Add to GitHub Profile** to save the asset(s), marked README link, and optional 6-hourly refresh workflow (`.github/workflows/gitcity.yml`) in one commit (or open a Pull Request when branch rules block direct pushes).

If GitHub App credentials are not configured on the server, your `<username>/<username>` profile repository is missing, or repository write access is unavailable, the panel offers downloads, matching copyable Markdown, and links to open or create the profile repository on GitHub.

### Manual SVG or GIF bundle

1. Choose **Animated SVG** and click **Download SVG bundle (System, Light, Dark)**, or click **Download GIF**.
2. Copy the downloaded asset(s) into `assets/` at the root of your profile repository (for example, `LoganthP/LoganthP`). The filenames are ready to use.
3. Paste the linked snippet from the export panel or `GITCITY-README.md` into your root `README.md` inside `<!-- GITCITY:START -->` and `<!-- GITCITY:END -->` and commit.

| Asset in `assets/` | Appearance |
| --- | --- |
| `gitcity-contribution.svg` | Automatically follows the browser’s light or dark preference |
| `gitcity-contribution-light.svg` | Fixed light |
| `gitcity-contribution-dark.svg` | Fixed dark |
| `gitcity-contribution.gif` | Animated GIF (captures chosen theme and background) |

```markdown
<!-- GITCITY:START -->
[![Explore LoganthP’s GitCity](./assets/gitcity-contribution.svg)](https://YOUR-DEPLOYED-GITCITY.vercel.app/city/LoganthP)
<!-- GITCITY:END -->
```

Use **Copy HTML** to generate a GitHub-compatible `<picture>` embed wrapped in a single `<a href="...">` pointing at your interactive GitCity URL.

### Refresh repository SVG or GIF automatically

1. Keep **Install/update 6-hourly refresh workflow** enabled when publishing (or copy `.github/workflows/gitcity.yml` from the export panel / setup ZIP). Both **Repository SVG** (updating all 3 SVGs) and **Repository GIF** (updating `assets/gitcity-contribution.gif`) are supported.
2. In the profile repository, open **Actions → Update GitCity README → Run workflow**. The scheduled job (`17 */6 * * *`) commits only changed files and keeps the last successful assets intact if GitHub fails or the calendar is unavailable.
3. If GitHub denies calendar access, add an Actions secret named `GITCITY_TOKEN` with permission to read the calendar.

### Deploy and embed a Live SVG

1. Push the GitCity project to its own GitHub source repository. Keep `vercel.json`, `api/`, and `pnpm-lock.yaml` at the repository root.
2. In Vercel, select **Add New → Project**, import that source repository, and choose **Other** as the framework preset. Leave Root Directory at the repository root and use the included build settings.
3. Set the server-side `GITHUB_TOKEN` (and optional `PUBLIC_APP_URL` plus GitHub App env vars) in Vercel’s **Production** environment. Deploy, then copy the public **Production** domain from the Vercel project. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
4. Open **Export → Animated Contribution Park**, select **Live SVG from deployed GitCity**, enter the Production URL, and publish. No asset files are uploaded — `README.md` embeds the live SVG URL wrapped in your interactive city link.

Live SVG endpoints fetch fresh contribution calendars whenever the server cache expires (`CACHE_TTL_SECONDS`, default `1800`s). Note that GitHub proxies README images through `camo.githubusercontent.com`, which may serve cached image bytes briefly after GitCity’s upstream cache refreshes.

### Keeping the website fresh

An open city page re-polls GitHub data every 10 minutes (and when you return to the tab); the
server caches each profile for `CACHE_TTL_SECONDS`. The ↻ button forces a refresh (rate-limited
to once per 30 s per user).

## CLI Usage

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @gitcity/cli... build
node packages/cli/dist/bin.js themes list
node packages/cli/dist/bin.js export --demo --format skyline --theme github-dark --output assets/gitcity-contribution.svg
node packages/cli/dist/bin.js validate-theme ./themes/sakura/theme.json
node packages/cli/dist/bin.js export --username octocat --theme emerald --format svg --output city.svg
```

## Docker Self-Hosting

```bash
docker compose up -d --build
```

See [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Vercel and Docker details.

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [REST & SVG API Reference](docs/API.md)
- [Procedural City Engine](docs/CITY_ENGINE.md)
- [Theme SDK Guide](docs/THEMES.md)
- [Deployment Guide (Vercel)](docs/DEPLOYMENT.md)
- [Self-Hosting Guide (Docker)](docs/SELF_HOSTING.md)
- [Performance Report & Engineering](docs/PERFORMANCE.md)
- [Privacy Policy](docs/PRIVACY.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Known Limitations

- **Unauthenticated REST Fallback**: Without `GITHUB_TOKEN`, GitHub's GraphQL API cannot be queried; GitCity falls back to public REST metadata (`profile` and `repositories`), explicitly marking contribution calendars, per-repository commit counts, PRs, and reviews as unavailable rather than fabricating values.
- **Historical Snapshots**: GitHub does not expose historical star/fork counts or deleted repositories. The timeline module reconstructs growth from actual repository creation timestamps and available calendar records and labels this clearly.
- **Very Large Accounts**: Accounts exceeding the configured repository cap (`MAX_REPOSITORIES`, default `1000`) are truncated with a notice, and large cities aggregate lower-activity repositories into labeled district clusters to maintain smooth frame rates.

## Roadmap

- Custom `.glb` landmark packs via community Theme SDK submissions
- Optional WebGPU renderer backend when widely supported across browsers
- Community gallery search for published snapshots when Neon PostgreSQL is configured

## License & Credits

Released under the [MIT License](LICENSE). Built with open-source libraries including Three.js, React Three Fiber, Hono, Octokit, Tailwind CSS, Recharts, and Lucide icons.
