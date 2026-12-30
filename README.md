<div align="center">

<img src="./assets/banner.svg" alt="GitCity — Every Commit Builds Your World" width="100%"/>

<br/>

### 🏙️ GitHub Contribution Universe

**Turn any GitHub profile into an explorable, procedurally generated 3D city.**
Repositories become buildings. Languages become districts. Stars, forks, PRs and streaks become landmarks.

<br/>

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981?style=for-the-badge)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.2.0-22d3ee?style=for-the-badge)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%E2%89%A5%2020-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-workspace-F69220?style=for-the-badge&logo=pnpm&logoColor=white)](https://pnpm.io)
[![CI](https://img.shields.io/github/actions/workflow/status/LoganthP/GitCity/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/LoganthP/GitCity/actions/workflows/ci.yml)

![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?style=flat-square&logo=hono&logoColor=white)
![GraphQL](https://img.shields.io/badge/GitHub_GraphQL-E10098?style=flat-square&logo=graphql&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Neon_Postgres-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

[**Quick Start**](#-quick-start) ·
[**Features**](#-features) ·
[**Architecture**](#-architecture) ·
[**Profile Embed**](#-add-gitcity-to-your-github-profile) ·
[**API**](#-api-reference) ·
[**Docs**](#-documentation)

</div>

<img src="./assets/divider.svg" alt="" width="100%"/>

## 📖 Overview

**GitCity** reads real GitHub data (repositories, languages, stars, forks, pull requests and your contribution calendar) and converts it into a **deterministic 3D city** you can fly through in the browser. The same data also powers **animated SVG / GIF / PNG exports** that you can drop straight into your profile README, so your GitHub page shows a live skyline that links back to your interactive city.

<h3 align="center">🏙️ My GitCity Contribution Park</h3>

<p align="center">
  <a href="https://gitcity-iypxbx4qr-loganthps-projects.vercel.app/city/LoganthP">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/gitcity-contribution-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="./assets/gitcity-contribution-light.svg" />
      <img src="./assets/gitcity-contribution.svg" alt="Explore LoganthP’s animated GitHub contribution park" width="900" />
    </picture>
  </a>
</p>

| 🏢 Repository → Building | 🌆 Language → District | ⭐ Stars → Rooftop monument | 🔥 Streak → Energy tower |
| :---: | :---: | :---: | :---: |
| Height and footprint come from real activity | 11 technology districts | Forks add annexe pavilions | PRs appear as cranes, issues as pylons |

> [!NOTE]
> Same username, same theme, same year → **the same city every time**. The generator is seeded, so cities are reproducible and comparable.

## ✨ Features

| | Feature | Details |
| :---: | --- | --- |
| 🌐 | **Real GitHub data** | GraphQL with cursor pagination, rate-limit backoff, ETag caching and request de-duplication. Falls back to public REST when no token is set. |
| 🏗️ | **Procedural city engine** | Framework-independent engine producing collision-free buildings, districts, monuments, cranes, pylons and a Contribution Calendar Park. |
| 🏙️ | **Cinematic city** | A generated building per repository inside a living city: traffic, trains, boats, weather, day/night lighting, street-level and flyover cameras. |
| 🎮 | **3D + 2D explorer** | React Three Fiber with `InstancedMesh` batching, idle rendering and perspective / orthographic / isometric / top-down / cinematic / first-person cameras. Auto 2D fallback if WebGL is unavailable. |
| 🎨 | **10 themes + Theme SDK** | `emerald` `sakura` `neon` `voxel` `cosmic` `medieval` `tropical` `winter` `minimalist` `blueprint`, plus Zod-validated custom themes. |
| 🕰️ | **Time travel & compare** | Reconstructed growth timeline, plus side-by-side comparison of two users. |
| 🏆 | **Achievements** | A GitCity achievement engine evaluated per profile and year. |
| 🖼️ | **Exports** | Animated 3D skyline SVG, Contribution Park SVG / GIF / PNG, JSON and more. |
| 🤖 | **GitHub Action + CLI** | Refresh README assets every 6 hours, or generate them from your terminal. |
| 🔐 | **Privacy-first** | Token stays server-side, public read-only scope is enough, optional database. See [PRIVACY](docs/PRIVACY.md). |
| ♿ | **Accessible** | Axe checks in E2E tests, reduced-motion support and keyboard-friendly UI. |

## 🏛️ Architecture

### System overview

```mermaid
flowchart LR
  U(["👤 GitHub username"]) --> W["🖥️ React + Three.js Explorer<br/>apps/web"]
  W -->|"/api/*"| A["⚡ Hono API<br/>packages/api-server"]
  A --> G["🔌 GitHub Client<br/>GraphQL + REST fallback"]
  G --> GH[("🐙 GitHub API")]
  G --> N["🧹 Data Normalizer"]
  N --> E["🏙️ Procedural City Engine"]
  E --> R3["🧊 3D Renderer<br/>camera, lighting, textures"]
  E --> RS["🖼️ SVG / GIF / PNG Renderer"]
  E --> AC["🏆 Achievement Engine"]
  A -. optional .-> DB[("🐘 Neon PostgreSQL<br/>published cities")]
  RS --> README(["📄 Your profile README"])

  classDef main fill:#0f172a,stroke:#22d3ee,color:#e2e8f0,stroke-width:1.5px;
  classDef ext fill:#1e1b4b,stroke:#a78bfa,color:#e2e8f0;
  class W,A,G,N,E,R3,RS,AC main;
  class GH,DB,README,U ext;
```

### Request lifecycle

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Web as React Explorer
  participant API as Hono API
  participant Cache as Server Cache (TTL)
  participant GH as GitHub API
  participant Eng as City Engine

  User->>Web: Open /city/<username>
  Web->>API: GET /api/v1/city/<username>?theme=emerald
  API->>Cache: lookup(username, year)
  alt cache hit
    Cache-->>API: normalized data
  else cache miss
    API->>GH: GraphQL (profile, repos, calendar)
    GH-->>API: raw data
    API->>Cache: store (CACHE_TTL_SECONDS)
  end
  API->>Eng: generate(data, theme)
  Eng-->>API: deterministic CityModel
  API-->>Web: JSON + ETag
  Web-->>User: Interactive 3D city
  Note over Web,API: Open pages re-poll every 10 min
```

### Monorepo package layout

```mermaid
flowchart TB
  subgraph APPS["apps"]
    WEB["@gitcity/web"]
  end
  subgraph CORE["core packages"]
    TYPES["shared-types"]
    THEME["theme-sdk"]
    GHC["github-client"]
    NORM["data-normalizer"]
    ENG["city-engine"]
    ACH["achievements"]
  end
  subgraph RENDER["renderers"]
    R3D["renderer-3d"]
    RSVG["renderer-svg"]
  end
  subgraph DELIVERY["delivery"]
    APIS["api-server"]
    CLI["cli"]
  end

  TYPES --> THEME & GHC & ACH
  GHC --> NORM
  THEME --> ENG
  ACH --> ENG
  THEME --> R3D & RSVG
  NORM --> APIS & CLI & WEB
  ENG --> APIS & CLI & WEB
  RSVG --> APIS & CLI & WEB
  R3D --> WEB

  classDef a fill:#052e2b,stroke:#34d399,color:#d1fae5;
  classDef b fill:#0c1f3a,stroke:#22d3ee,color:#cffafe;
  classDef c fill:#2a1245,stroke:#a78bfa,color:#ede9fe;
  classDef d fill:#3a1226,stroke:#f472b6,color:#fce7f3;
  class WEB a;
  class TYPES,THEME,GHC,NORM,ENG,ACH b;
  class R3D,RSVG c;
  class APIS,CLI d;
```

## 🧰 Tech Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Frontend** | React 19, Vite, TypeScript (strict) | App shell and build tooling |
| | Tailwind CSS v4, Framer Motion, Lucide | Styling, motion and icons |
| | Zustand, TanStack Query, React Router | State, data fetching and routing |
| | Recharts, Zod | Analytics charts and schema validation |
| **3D / 2D graphics** | Three.js, React Three Fiber, Drei, postprocessing | WebGL2 scene, `InstancedMesh` batching |
| | `@gitcity/renderer-svg`, `gifenc` | Animated SVG, GIF and PNG export |
| **Backend** | Node.js ≥ 20, Hono, TypeScript | API gateway and SVG endpoints |
| | Octokit, GitHub GraphQL + REST | Data source with REST fallback |
| | Neon PostgreSQL + Drizzle ORM *(optional)* | Published city snapshots |
| **Quality** | Vitest, Playwright, Axe, ESLint 10 | Unit, integration, E2E and a11y tests |
| **DevOps** | pnpm workspaces, Docker, Vercel, GitHub Actions | Monorepo, self-hosting, deploy and CI |

## 📂 Project Structure

```text
GitCity/
├── apps/
│   └── web/                  # React + Vite frontend (explorer, landing, export studio)
├── packages/
│   ├── shared-types/         # Shared TypeScript types and Zod schemas
│   ├── theme-sdk/            # Theme manifests, validation and 10 built-in themes
│   ├── github-client/        # GraphQL + REST client with caching and backoff
│   ├── data-normalizer/      # Raw GitHub data → normalized models
│   ├── city-engine/          # Deterministic procedural city generator
│   ├── achievements/         # Achievement definitions and evaluation
│   ├── renderer-3d/          # Urban layout, architecture, shaders, camera and lighting
│   ├── renderer-svg/         # Skyline / Contribution Park SVG, GIF and PNG
│   ├── api-server/           # Hono API (Node server + Vercel entry)
│   └── cli/                  # `gitcity` command-line tool
├── themes/                   # Custom theme examples and template
├── api/                      # Vercel function entry
├── docs/                     # Architecture, API, deployment guides
├── tests/                    # unit / integration / e2e / fixtures
├── scripts/                  # Repo checks and GitHub Action generator
├── action.yml                # Reusable composite GitHub Action
├── Dockerfile
└── docker-compose.yml
```

## 🚀 Quick Start

### Prerequisites

| Requirement | Version | Notes |
| --- | --- | --- |
| **Node.js** | `>= 20` | CI runs on Node 22 |
| **pnpm** | `>= 9` | Enable with `corepack enable` |
| **Git** | any recent | To clone the repo |
| **GitHub token** | optional | Public read-only scope is enough. Needed for contribution calendars, per-repo commits, PRs and reviews |

### 1. Clone and install

```bash
git clone https://github.com/LoganthP/GitCity.git
cd GitCity

corepack enable          # makes the pinned pnpm version available
pnpm install
```

### 2. Configure environment

**macOS / Linux**

```bash
cp .env.example .env
```

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

Open `.env` and set your token (recommended):

```env
GITHUB_TOKEN=ghp_your_token_here
```

> [!TIP]
> No token? GitCity still runs. It uses public REST data and clearly marks contribution calendars, per-repo commit counts, PRs and reviews as *unavailable* instead of inventing values. `/api/health` reports `503 degraded` in that mode.

> [!WARNING]
> Never prefix secrets with `VITE_`. Anything starting with `VITE_` is baked into the public frontend bundle.

### 3. Start the project

```bash
pnpm dev
```

This starts both servers in parallel:

| Service | URL | Role |
| --- | --- | --- |
| 🖥️ **Web app** (Vite) | http://localhost:5173 | Open this one in your browser |
| ⚡ **API server** (Hono) | http://localhost:8080 | Vite proxies `/api/*` here |

Then open **http://localhost:5173**, enter a GitHub username (for example `LoganthP`) and explore the city. Your city page lives at `/city/<username>`.

Quick API sanity check:

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/v1/demo
```

### 4. Build for production

```bash
pnpm build
pnpm --filter @gitcity/api-server start     # serves the compiled API on PORT (default 8080)
```

## 🧪 Commands Cheat Sheet

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the API (`tsx watch`) and the Vite web app together |
| `pnpm build` | Builds every package and the web app |
| `pnpm lint` | ESLint across the repo |
| `pnpm typecheck` | TypeScript checks for all workspaces |
| `pnpm test` | Full Vitest run |
| `pnpm test:unit` | Unit tests only |
| `pnpm test:integration` | Integration tests only |
| `pnpm test:e2e` | Playwright E2E and accessibility tests |
| `node scripts/capture-scene-assets.mjs` | After changing the 3D scene: refresh the shader list that keeps the first load fast (`previews` redraws the landing page stills) |
| `pnpm format:check` | Repo security and policy checks |

Run everything CI runs:

```bash
pnpm install --frozen-lockfile && pnpm format:check && pnpm lint && pnpm build && pnpm typecheck && pnpm test
```

> First time running E2E? Install browsers once with `pnpm exec playwright install`.

## ⚙️ Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `GITHUB_TOKEN` | *(empty)* | GitHub PAT for GraphQL data. **Server-side only** |
| `GITHUB_API_URL` | `https://api.github.com` | Override for GitHub Enterprise |
| `GITHUB_GRAPHQL_URL` | `https://api.github.com/graphql` | Override for GitHub Enterprise |
| `CACHE_TTL_SECONDS` | `1800` | Server cache lifetime per profile |
| `MAX_REPOSITORIES` | `1000` | Repo cap. Larger accounts are clustered into districts |
| `DEFAULT_THEME` | `emerald` | Theme used when none is requested |
| `PORT` | `8080` | API server port |
| `NODE_ENV` | `development` | Runtime mode |
| `PUBLIC_APP_URL` | *(empty)* | Public HTTPS URL, used when generating README links |
| `ALLOWED_ORIGINS` | localhost origins | Comma-separated CORS allow-list |
| `RATE_LIMIT_RPM` | `60` | Requests per minute limit |
| `GITHUB_APP_CLIENT_ID` / `_CLIENT_SECRET` / `_SLUG` | *(empty)* | Optional: enables one-click "Add to GitHub Profile" |
| `GITHUB_OAUTH_SESSION_SECRET` | *(empty)* | Optional: signs the encrypted OAuth session cookie |
| `DATABASE_URL` | *(empty)* | Optional Neon PostgreSQL URL for published cities |
| `VITE_GITCITY_REPO` | `LoganthP/gitcity` | Public: repo linked in the header and generated workflows |

## 🖼️ Add GitCity to Your GitHub Profile

GitCity can render an **animated 3D contribution skyline** for your profile README and make it **clickable**, so visitors land on your interactive city.

### Option A: Live SVG (zero setup, always fresh)

Once GitCity is deployed (see [Deploy](#-deploy-to-vercel)), embed the endpoint directly:

```markdown
[![My GitCity](https://YOUR-DEPLOYED-GITCITY.vercel.app/api/svg/skyline?username=YOUR_USERNAME&theme=auto&animation=wave)](https://YOUR-DEPLOYED-GITCITY.vercel.app/city/YOUR_USERNAME)
```

| Query param | Values | Default |
| --- | --- | --- |
| `username` | any GitHub user | required |
| `theme` | `auto`, `github`, `github-dark`, or any theme id | `auto` |
| `animation` | `wave`, `rise`, `none` | `wave` |
| `width` | pixels | `900` |

### Option B: Scheduled GitHub Action (commits the asset to your repo)

In your profile repository (`YOUR_USERNAME/YOUR_USERNAME`), create `.github/workflows/gitcity.yml`:

```yaml
name: Update GitCity README
on:
  schedule:
    - cron: '17 */6 * * *'      # every 6 hours
  workflow_dispatch:

permissions:
  contents: write

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: LoganthP/GitCity@main
        with:
          username: ${{ github.repository_owner }}
          skyline_output_path: assets/gitcity-skyline.svg
          skyline_theme: auto
          skyline_animation: wave
          public_url: https://YOUR-DEPLOYED-GITCITY.vercel.app
          github_token: ${{ secrets.GITCITY_TOKEN || github.token }}

      - name: Commit changed assets
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add assets/
          git diff --staged --quiet || (git commit -m "chore: refresh GitCity skyline" && git push)
```

Then reference the file in your profile README:

```markdown
<!-- GITCITY:START -->
[![Explore my GitCity](./assets/gitcity-skyline.svg)](https://YOUR-DEPLOYED-GITCITY.vercel.app/city/YOUR_USERNAME)
<!-- GITCITY:END -->
```

> [!TIP]
> If GitHub denies calendar access to the default token, add an Actions secret named `GITCITY_TOKEN` (a PAT that can read your contribution calendar).

### Option C: One-click publishing

Open **Export → Animated Contribution Park** in the app, pick a theme and layout, then click **Connect GitHub to Publish**. GitCity previews the exact diff and commits the assets plus a marked README block to your `<username>/<username>` repo (or opens a PR if branch rules block direct pushes). This needs the optional GitHub App variables from the table above.

```mermaid
flowchart LR
  A["Export panel"] --> B["Connect GitHub App"]
  B --> C["Preview repo changes"]
  C --> D{"Direct push allowed?"}
  D -- yes --> E["Single commit"]
  D -- no --> F["Open Pull Request"]
  E --> G["README shows clickable skyline"]
  F --> G
```

## ✅ Full Walkthrough: Animated Contribution Park on Your Profile

This is the complete, tested path for showing a clickable, auto-refreshing animation on your profile README (`<username>/<username>`). Replace `LoganthP` with your own username.

```mermaid
flowchart LR
  A["1. Export SVG bundle"] --> B["2. Add to assets/"]
  B --> C["3. Embed in README"]
  C --> D["4. Add refresh workflow"]
  D --> E["5. Run and verify"]
```

### 1. Add the exported SVGs to your profile repository

In GitCity open **Export → Animated Contribution Park → Download SVG bundle (System, Light, Dark)**. Unzip `gitcity-<username>-svg-bundle.zip`, confirm each SVG contains animation, and copy all three into `assets/` in your profile repository.

| File | Purpose |
| --- | --- |
| `gitcity-contribution.svg` | Automatic appearance and fallback image |
| `gitcity-contribution-light.svg` | Light appearance |
| `gitcity-contribution-dark.svg` | Dark appearance |

### 2. Embed the animation in your README

Add a section (for example under **Live Activity**) that uses a `<picture>` element to pick the light or dark SVG, with the automatic file as the fallback. Wrapping it in a link lets visitors click the animation to open your interactive city.

```html
<!-- GITCITY:START -->
<h3 align="center">My GitCity Contribution Park</h3>
<p align="center">
  <a href="https://YOUR-DEPLOYED-GITCITY.vercel.app/city/LoganthP">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/gitcity-contribution-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/gitcity-contribution-light.svg">
      <img alt="Explore LoganthP's GitCity" src="./assets/gitcity-contribution.svg" width="100%">
    </picture>
  </a>
</p>
<!-- GITCITY:END -->
```

### 3. Add or update the refresh workflow

If your profile repo already has `.github/workflows/gitcity.yml` from another renderer, replace it with the one below. It keeps the six-hour schedule and the manual **Run workflow** button, checks out GitCity, builds the renderer, fetches your current contribution calendar, regenerates all three SVGs, and commits them **only when their contents change**. If rendering fails, the previous SVGs stay in place.

```yaml
name: Update GitCity README

on:
  schedule:
    - cron: '17 */6 * * *'     # every 6 hours
  workflow_dispatch:           # manual "Run workflow" button

permissions:
  contents: write

concurrency:
  group: gitcity-readme
  cancel-in-progress: true

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout profile repository
        uses: actions/checkout@v4

      - name: Checkout GitCity renderer
        uses: actions/checkout@v4
        with:
          repository: LoganthP/GitCity
          ref: main                 # tip: pin to a commit SHA for reproducible runs
          path: .gitcity

      - uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Setup pnpm (explicit version)
        uses: pnpm/action-setup@v4
        with:
          version: '12.23.0'        # match "packageManager" in GitCity's package.json

      - name: Build renderer
        working-directory: .gitcity
        run: |
          pnpm install --frozen-lockfile
          pnpm --filter @gitcity/cli... build

      - name: Generate animated SVGs
        env:
          GITHUB_TOKEN: ${{ secrets.GITCITY_TOKEN || github.token }}
          GITCITY_USERNAME: ${{ github.repository_owner }}
          GITCITY_FORMAT: animated-svg
          GITCITY_APPEARANCE_BUNDLE: 'true'      # System, Light and Dark variants
          GITCITY_OUTPUT: assets/gitcity-contribution.svg
          GITCITY_THEME: emerald
          GITCITY_ANIMATION: wave
          GITCITY_WORKSPACE: ${{ github.workspace }}
          GITCITY_ACTION_PATH: ${{ github.workspace }}/.gitcity
        run: node .gitcity/scripts/action-generate.mjs

      - name: Commit changed SVGs
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add assets/*.svg
          git diff --staged --quiet && echo "No changes." && exit 0
          git commit -m "chore: refresh GitCity contribution SVGs"
          git push
```

> [!IMPORTANT]
> The `LoganthP/GitCity@main` composite action can fail with a pnpm version resolution error on some setups. Checking out the repo and installing an explicit pnpm version, as above, avoids that.

### 4. Test it on GitHub

1. Open your profile repo → **Actions → Update GitCity README → Run workflow**.
2. Wait for the run to turn green. A commit named `chore: refresh GitCity contribution SVGs` appears only if the SVGs changed.
3. Open your profile page and confirm that the image loads, animates, and links to `/city/<username>`.

> [!NOTE]
> The README displays the SVGs straight from GitHub, so they work without your deployment. The interactive city link needs your Vercel deployment to be **publicly accessible**. If Vercel **Deployment Protection** (Vercel Authentication) is on, anonymous visitors are redirected to sign in. Turn it off for the production domain under **Project → Settings → Deployment Protection** so everyone can open your city.

## 🐳 Docker Self-Hosting

```bash
cp .env.example .env          # set GITHUB_TOKEN
docker compose up -d --build
```

Open **http://localhost:8088** (change with `HOST_PORT`). Check health and logs:

```bash
curl http://localhost:8088/api/health
docker compose logs -f gitcity
docker compose down
```

More in [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md).

## ▲ Deploy to Vercel

1. Push the repo to GitHub, keeping `vercel.json`, `api/` and `pnpm-lock.yaml` at the repository root.
2. In Vercel choose **Add New → Project**, import the repo and leave Root Directory at the repository root.
3. Add `GITHUB_TOKEN` (and optionally `PUBLIC_APP_URL` and the GitHub App variables) under **Production** environment variables.
4. Deploy, then verify:

```bash
curl https://YOUR-PROJECT.vercel.app/api/health
curl "https://YOUR-PROJECT.vercel.app/api/svg/skyline?demo=true"
```

Details in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## 💻 CLI

```bash
pnpm install --frozen-lockfile
pnpm --filter @gitcity/cli... build

# list themes
node packages/cli/dist/bin.js themes list

# export a demo skyline
node packages/cli/dist/bin.js export --demo --format skyline --theme github-dark --output assets/gitcity-contribution.svg

# export a real user's city
node packages/cli/dist/bin.js export --username octocat --theme emerald --format svg --output city.svg

# validate a custom theme
node packages/cli/dist/bin.js validate-theme ./themes/sakura/theme.json
```

## 🎨 Custom Themes

Copy `themes/_template/theme.json`, edit colors and props, then validate it:

```bash
cp -r themes/_template themes/my-theme
node packages/cli/dist/bin.js validate-theme ./themes/my-theme/theme.json
```

See [docs/THEMES.md](docs/THEMES.md) for the full manifest reference.

## 🔌 API Reference

| Method | Endpoint | Description |
| :---: | --- | --- |
| `GET` | `/api/health` | `200` when a token is configured, `503 degraded` when not |
| `GET` | `/api/v1/config` | Public runtime metadata |
| `GET` | `/api/v1/themes` | Built-in theme manifests |
| `GET` | `/api/v1/demo` | Labeled demonstration city |
| `GET` | `/api/v1/profile/:username` | Normalized profile |
| `GET` | `/api/v1/repositories/:username` | Public repositories |
| `GET` | `/api/v1/contributions/:username?year=YYYY` | Calendar, totals and streaks |
| `GET` | `/api/v1/city/:username?theme=emerald` | Full deterministic city model |
| `GET` | `/api/v1/timeline/:username` | Reconstructed growth timeline |
| `GET` | `/api/v1/achievements/:username` | Achievements and progress |
| `GET` | `/api/v1/compare?left=A&right=B` | Side-by-side comparison |
| `GET` | `/api/svg/skyline?username=U` | Animated 3D contribution skyline |
| `GET` | `/api/svg/contribution-park/animated?username=U` | Animated Contribution Park |
| `GET` | `/api/export/contribution-park?username=U&format=gif` | GIF / PNG / SVG export |

Full reference: [docs/API.md](docs/API.md).

## 🩺 Troubleshooting

| Symptom | Fix |
| --- | --- |
| `pnpm: command not found` or wrong version | Run `corepack enable`, then reopen your terminal |
| Calendar or PR data shows as unavailable | Set `GITHUB_TOKEN` in `.env` and restart `pnpm dev` |
| Frontend loads but API calls fail | Another program (Jenkins, for example) may be using port `8080`. Set a free port such as `PORT=8787` in `.env` and restart `pnpm dev` |
| Blank 3D scene | Your browser or GPU lacks WebGL2. GitCity falls back to the 2D explorer |
| CORS errors on a custom host | Add your origin to `ALLOWED_ORIGINS` |
| Profile README image looks stale | GitHub proxies images through Camo, so allow a few minutes after cache refresh |

More in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## ⚠️ Known Limitations

- **No token = limited data.** GraphQL needs a token, so calendars, per-repo commits, PRs and reviews are marked unavailable rather than fabricated.
- **No historical snapshots.** GitHub does not expose past star or fork counts, so the timeline is reconstructed from repository creation dates and calendar records, and labeled as such.
- **Very large accounts.** Beyond `MAX_REPOSITORIES` (default 1000) the list is truncated, and low-activity repos are clustered into district blocks to keep frame rates smooth.

## 🗺️ Roadmap

- [ ] Custom `.glb` landmark packs through the Theme SDK
- [ ] Optional WebGPU renderer backend
- [ ] Community gallery for published snapshots (with Neon PostgreSQL)

## 📚 Documentation

| Guide | Topic |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | System design and data flow |
| [API](docs/API.md) | REST and SVG endpoints |
| [City Engine](docs/CITY_ENGINE.md) | How the procedural generator works |
| [Themes](docs/THEMES.md) | Theme SDK guide |
| [Deployment](docs/DEPLOYMENT.md) | Vercel setup |
| [Self-Hosting](docs/SELF_HOSTING.md) | Docker setup |
| [Performance](docs/PERFORMANCE.md) | Rendering and engineering notes |
| [Privacy](docs/PRIVACY.md) | What data is read and stored |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Common problems |
| [Changelog](CHANGELOG.md) | Release history |

## 🤝 Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first.

```bash
git checkout -b feat/my-feature
pnpm lint && pnpm typecheck && pnpm test
git commit -m "feat: add my feature"
git push origin feat/my-feature
```

Then open a Pull Request. Security issues: see [SECURITY.md](SECURITY.md).

<img src="./assets/divider.svg" alt="" width="100%"/>

## 📄 License

Released under the [MIT License](LICENSE).
<img src="./assets/divider.svg" alt="" width="100%"/>

<div align ="center">
⭐ **If GitCity helped you, star the repo. Every star adds a monument to the skyline.** ⭐
</div>
