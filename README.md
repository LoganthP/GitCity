<div align="center">

<a href="https://gitcity-nu.vercel.app"><img src="./assets/banner.svg" alt="GitCity. Every Commit Builds Your World." width="100%"/></a>

<br/>

**GitCity turns any GitHub profile into a 3D city you can walk through.**<br/>
Every repository is a building, every language is a district, and your year of contributions is a park by the water.

[**Open the app**](https://gitcity-nu.vercel.app) &nbsp;|&nbsp; [**Try the demo city**](https://gitcity-nu.vercel.app/demo) &nbsp;|&nbsp; [**Visit my city**](https://gitcity-nu.vercel.app/city/LoganthP) &nbsp;|&nbsp; [**Put it on your profile**](#add-gitcity-to-your-github-profile)

[![CI](https://img.shields.io/github/actions/workflow/status/LoganthP/GitCity/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI&labelColor=14231e)](https://github.com/LoganthP/GitCity/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-00684a?style=flat-square&labelColor=14231e)](LICENSE)
[![Node 20 or newer](https://img.shields.io/badge/node-%E2%89%A5%2020-00684a?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=14231e)](https://nodejs.org)
![React 19](https://img.shields.io/badge/React-19-2450b2?style=flat-square&logo=react&logoColor=white&labelColor=14231e)
![Three.js](https://img.shields.io/badge/Three.js-r187-2450b2?style=flat-square&logo=threedotjs&logoColor=white&labelColor=14231e)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-2450b2?style=flat-square&logo=typescript&logoColor=white&labelColor=14231e)

<br/>

<a href="https://gitcity-nu.vercel.app"><img src="./assets/hero.webp" alt="The GitCity landing page. Signs for languages, stars and pull requests float over a moving 3D city, then fly into it as the page scrolls to the words Push code. Watch it rise." width="100%"/></a>

</div>

## Contents

- [How to read the city](#how-to-read-the-city)
- [What you can do](#what-you-can-do)
- [Ten themes](#ten-themes)
- [Quick start](#quick-start)
- [Add GitCity to your GitHub profile](#add-gitcity-to-your-github-profile)
- [Deploy your own](#deploy-your-own)
- [How it works](#how-it-works)
- [API](#api) and [command line](#command-line)
- [Development](#development)
- [Troubleshooting](#troubleshooting)

<img src="./assets/divider.svg" alt="" width="100%"/>

## How to read the city

<img src="./assets/city-key.svg" alt="A tower with its parts labelled. Height is commits, the rooftop star is stars, side blocks are forks, the crane is pull requests, the amber pylon is open issues, the colour is the main language, and the green park is your year of contributions." width="100%"/>

| On GitHub | In the city |
| --- | --- |
| A public repository | One building. On very large profiles, smaller repositories share one |
| Its main language | The district it stands in, and its colour |
| Commits on the default branch | Height. Each extra floor takes more commits than the last |
| Stars | A rooftop star, in three sizes from 10, 100 and 1,000 stars |
| Forks | Smaller blocks around the base, up to six |
| Pull requests | A tower crane beside the building |
| Open issues | An amber service pylon |
| Longest and current streak | Energy towers near the centre |
| Contribution calendar | The park, one plot per day |
| Archived repository | Faded, weathered walls |

Streets, traffic, trees and the blocks around your repositories are scenery. They have neutral colours, cannot be clicked, and never stand for GitHub data.

> [!NOTE]
> The same data always builds the same city. New repositories are added at the outer edge of their district, so the buildings you already know stay where they are.

## What you can do

### Explore the whole city

<img src="./assets/screenshots/explorer.webp" alt="The city explorer showing LoganthP's 53 repositories as a city, with a profile card, a control dock, a district map and a bar of modules along the bottom" width="100%"/>

Type a username and the city opens with everything in reach: search, year and theme along the top, eight modules along the bottom, and the camera and display controls on the right. Hover over a building for its name, click it for its details, or click a district on the map to fly there.

### Find any repository

<img src="./assets/screenshots/districts-and-inspector.webp" alt="The TypeScript Quarter list beside the city, with the GitCity repository selected and its stars, commits, pull requests and dates shown on the right" width="100%"/>

**Districts** lists every repository by language, with search and sorting. Choosing one flies the camera to its building and opens the inspector, which shows the GitHub facts and how each one shaped the building.

### See it at night

<img src="./assets/screenshots/night.webp" alt="The same city at night in the dark interface, with lit windows and street lights" width="100%"/>

Pick a time of day from sunrise to night, or let the day cycle by itself. The interface has its own light and dark modes.

### Measure it

<img src="./assets/screenshots/analytics.webp" alt="The analytics panel with contributions, commits, streaks and repositories by language" width="100%"/>

**Analytics** covers contributions, streaks, languages, and a district comparison by repositories, stars, forks or commits. Anything GitHub did not provide is marked *Not available*. GitCity never fills a gap with a made-up number.

<details>
<summary><b>All eight modules</b></summary>

<br/>

| Module | What it does |
| --- | --- |
| **Explore** | The open city, with nothing covering it |
| **Districts** | Every repository by language, with search and sorting |
| **Analytics** | Totals, streaks, languages and district comparison |
| **Timeline** | Replays the city's growth by year, rebuilt from repository creation dates and the contribution calendar |
| **Milestones** | Twelve GitCity goals with your progress. These are GitCity's own, not GitHub badges |
| **Compare** | Two GitHub users side by side |
| **Customize** | Theme, time of day, weather, building style, spacing and visibility, with undo |
| **Export** | README animations, images, video, data and a 3D model |

</details>

<details>
<summary><b>Camera and display controls</b></summary>

<br/>

| Group | Controls |
| --- | --- |
| **Navigation** | Zoom in, zoom out, fit the entire city, reset the camera |
| **Camera** | Isometric, perspective, top-down, cinematic flyover, first person (walk with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, drag to look), flat projection |
| **Display** | Animations, day and night, city labels, city map, fullscreen, hide the interface, switch between 2D and 3D |
| **Quality** | Battery saver, Low, Balanced, High, Ultra |

Every control has a tooltip. The arrows at the top of the dock show the labels.

</details>

<details>
<summary><b>Quality levels</b></summary>

<br/>

GitCity picks a starting level for your device and suggests a lighter one if the city is not running smoothly. You can change it at any time.

| | Battery saver | Low | Balanced | High | Ultra |
| --- | :---: | :---: | :---: | :---: | :---: |
| Shadows | – | – | ✓ | ✓ | ✓ |
| Glow and colour grading | – | – | ✓ | ✓ | ✓ |
| Ambient shading | – | – | – | ✓ | ✓ |
| Water reflections | – | – | – | ✓ | ✓ |
| Vehicles | 0 | 26 | 60 | 100 | 150 |
| People | 0 | 0 | 70 | 150 | 260 |

</details>

### Take it anywhere

<p align="center"><img src="./assets/screenshots/phone.webp" alt="GitCity on a phone: the city, the district list and the analytics panel" width="82%"/></p>

GitCity works on phones, supports reduced motion and high contrast, and can be used with a keyboard. If a device cannot run WebGL, the 2D city takes over.

<img src="./assets/divider.svg" alt="" width="100%"/>

## Ten themes

Same streets, different city.

<table>
  <tr>
    <td width="50%"><img src="./assets/themes/emerald.webp" alt="Emerald Metropolis" width="100%"/><br/><b>Emerald Metropolis</b> <code>emerald</code></td>
    <td width="50%"><img src="./assets/themes/sakura.webp" alt="Sakura Village" width="100%"/><br/><b>Sakura Village</b> <code>sakura</code></td>
  </tr>
  <tr>
    <td><img src="./assets/themes/neon.webp" alt="Neon District" width="100%"/><br/><b>Neon District</b> <code>neon</code></td>
    <td><img src="./assets/themes/voxel.webp" alt="Voxel World" width="100%"/><br/><b>Voxel World</b> <code>voxel</code></td>
  </tr>
  <tr>
    <td><img src="./assets/themes/cosmic.webp" alt="Cosmic Colony" width="100%"/><br/><b>Cosmic Colony</b> <code>cosmic</code></td>
    <td><img src="./assets/themes/medieval.webp" alt="Medieval Kingdom" width="100%"/><br/><b>Medieval Kingdom</b> <code>medieval</code></td>
  </tr>
  <tr>
    <td><img src="./assets/themes/tropical.webp" alt="Tropical Paradise" width="100%"/><br/><b>Tropical Paradise</b> <code>tropical</code></td>
    <td><img src="./assets/themes/winter.webp" alt="Winter Wonderland" width="100%"/><br/><b>Winter Wonderland</b> <code>winter</code></td>
  </tr>
  <tr>
    <td><img src="./assets/themes/minimalist.webp" alt="Minimalist Studio" width="100%"/><br/><b>Minimalist Studio</b> <code>minimalist</code></td>
    <td><img src="./assets/themes/blueprint.webp" alt="Monochrome Blueprint" width="100%"/><br/><b>Monochrome Blueprint</b> <code>blueprint</code></td>
  </tr>
</table>

To make your own, copy `themes/_template`, change the colours and check it with the command line tool. The [theme guide](docs/THEMES.md) explains how.

<img src="./assets/divider.svg" alt="" width="100%"/>

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer, [pnpm](https://pnpm.io) 9 or newer, and Git.

**1. Get the code**

```bash
git clone https://github.com/LoganthP/GitCity.git
cd GitCity
corepack enable
pnpm install
```

**2. Add a GitHub token (recommended)**

```bash
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`. Then open `.env` and set:

```env
GITHUB_TOKEN=your_token_here
```

A token with read-only access to public data is enough. Without one, GitCity still builds your city from GitHub's public REST API, but contribution calendars, commits per repository, pull requests and reviews show as not available.

> [!WARNING]
> Keep `.env` out of Git, and never start a secret's name with `VITE_`. Vite builds those values into the public website.

**3. Start it**

```bash
pnpm dev
```

Open **http://localhost:5173**. The API runs beside it on port 8080, or on the `PORT` you set in `.env`. Your city lives at `/city/<username>`, and `/demo` needs no GitHub data at all.

<details>
<summary><b>Environment variables</b></summary>

<br/>

| Variable | Default | Purpose |
| --- | --- | --- |
| `GITHUB_TOKEN` | *(empty)* | GitHub token for full data. Stays on the server |
| `GITHUB_API_URL` | `https://api.github.com` | Change for GitHub Enterprise |
| `GITHUB_GRAPHQL_URL` | `https://api.github.com/graphql` | Change for GitHub Enterprise |
| `CACHE_TTL_SECONDS` | `1800` | How long the server keeps a profile |
| `MAX_REPOSITORIES` | `1000` | Most repositories read for one profile |
| `DEFAULT_THEME` | `emerald` | Theme used when none is asked for |
| `PORT` | `8080` | API port. The web app follows it |
| `NODE_ENV` | `development` | Runtime mode |
| `PUBLIC_APP_URL` | *(empty)* | Your public HTTPS address, used in README links |
| `ALLOWED_ORIGINS` | localhost addresses | Websites allowed to call the API, separated by commas |
| `RATE_LIMIT_RPM` | `60` | Requests allowed per minute |
| `GITHUB_APP_CLIENT_ID`<br/>`GITHUB_APP_CLIENT_SECRET`<br/>`GITHUB_APP_SLUG` | *(empty)* | Turns on one-click publishing |
| `GITHUB_OAUTH_SESSION_SECRET` | *(empty)* | Encrypts the publishing session cookie |
| `DATABASE_URL` | *(empty)* | Neon PostgreSQL, for published cities |
| `VITE_GITCITY_REPO` | `LoganthP/gitcity` | Public. Repository linked in the header and generated workflows |

</details>

<img src="./assets/divider.svg" alt="" width="100%"/>

<a id="github-profile-readme-embedding"></a>

## Add GitCity to your GitHub profile

This is my contribution park, redrawn from GitHub by a workflow every six hours. Click it to walk into the city.

<p align="center">
  <a href="https://gitcity-nu.vercel.app/city/LoganthP">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/gitcity-contribution-dark.svg"/>
      <source media="(prefers-color-scheme: light)" srcset="./assets/gitcity-contribution-light.svg"/>
      <img src="./assets/gitcity-contribution.svg" alt="LoganthP's animated GitHub contribution park. Click to explore the city." width="900"/>
    </picture>
  </a>
</p>

There are three ways to get yours:

| | Setup | Updates | Good for |
| --- | --- | --- | --- |
| [**Live image**](#1-live-image) | Paste one line | On each view, allowing for caching | Trying it out |
| [**Scheduled workflow**](#2-scheduled-workflow) | Add one file | Every six hours | An image that lives in your own repository |
| [**One-click publish**](#3-one-click-publish) | Connect GitHub in the app | When you publish | Your own deployment with a GitHub App |

The design studio for all three is in the app, under **Export**:

<img src="./assets/screenshots/export-studio.webp" alt="The export studio with a live preview and settings for layout, theme, animation, background and size" width="100%"/>

### 1. Live image

Paste this into the README of your profile repository, `YOUR_USERNAME/YOUR_USERNAME`, and change the username in both places:

```markdown
[![My GitCity](https://gitcity-nu.vercel.app/api/svg/skyline?username=YOUR_USERNAME&theme=auto)](https://gitcity-nu.vercel.app/city/YOUR_USERNAME)
```

| Setting | Values | Default |
| --- | --- | --- |
| `username` | Any GitHub username | Required |
| `theme` | `auto`, `github`, `github-dark` or a [theme id](#ten-themes) | `auto` |
| `animation` | `wave`, `rise`, `none` | `wave` |
| `width` | Pixels | `900` |

### 2. Scheduled workflow

The images are saved in your own repository, so they keep showing even if the GitCity website is down.

**Add the workflow.** In your profile repository, create `.github/workflows/gitcity.yml`:

<details>
<summary><b>Show the workflow file</b></summary>

```yaml
name: Update GitCity README

on:
  schedule:
    - cron: '17 */6 * * *'     # every 6 hours
  workflow_dispatch:           # adds a "Run workflow" button

permissions:
  contents: write

concurrency:
  group: gitcity-readme
  cancel-in-progress: true

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - name: Check out this profile repository
        uses: actions/checkout@v4

      - name: Check out GitCity
        uses: actions/checkout@v4
        with:
          repository: LoganthP/GitCity
          ref: main
          path: .gitcity

      - uses: actions/setup-node@v4
        with:
          node-version: '22'

      - uses: pnpm/action-setup@v4
        with:
          version: '12.23.0'   # same as "packageManager" in GitCity's package.json

      - name: Build the renderer
        working-directory: .gitcity
        run: |
          pnpm install --frozen-lockfile
          pnpm --filter @gitcity/cli... build

      - name: Draw the images
        env:
          GITHUB_TOKEN: ${{ secrets.GITCITY_TOKEN || github.token }}
          GITCITY_USERNAME: ${{ github.repository_owner }}
          GITCITY_FORMAT: animated-svg
          GITCITY_APPEARANCE_BUNDLE: 'true'   # automatic, light and dark versions
          GITCITY_OUTPUT: assets/gitcity-contribution.svg
          GITCITY_THEME: emerald
          GITCITY_ANIMATION: wave
          GITCITY_WORKSPACE: ${{ github.workspace }}
          GITCITY_ACTION_PATH: ${{ github.workspace }}/.gitcity
        run: node .gitcity/scripts/action-generate.mjs

      - name: Save the images if they changed
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add assets/*.svg
          git diff --staged --quiet && echo "No changes." && exit 0
          git commit -m "chore: refresh GitCity contribution SVGs"
          git push
```

</details>

**Run it once.** Open **Actions**, choose **Update GitCity README**, then **Run workflow**. When it finishes, your repository has three new images in `assets/`.

**Show them.** Add this to your profile README, with your username in the link:

```html
<p align="center">
  <a href="https://gitcity-nu.vercel.app/city/YOUR_USERNAME">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/gitcity-contribution-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/gitcity-contribution-light.svg">
      <img src="./assets/gitcity-contribution.svg" alt="Explore my GitCity" width="100%">
    </picture>
  </a>
</p>
```

> [!TIP]
> If the run cannot read your contribution calendar, create a GitHub token that can, and save it as an Actions secret named `GITCITY_TOKEN`.

This repository is also a composite action, for use as `LoganthP/GitCity@main`. Its inputs are listed in [action.yml](action.yml). If it stops on a pnpm version error, use the workflow above, which sets the version itself.

### 3. One-click publish

In the app, open **Export**, design the image, and connect GitHub. GitCity shows the exact changes before anything is written, then saves the images and a marked README block to your profile repository in one commit. If your branch rules block direct pushes, it opens a pull request.

This needs the GitHub App variables from the [environment table](#quick-start), so it is available on deployments that have set them.

### Other exports

**Export** also saves the city as SVG, PNG, a 3D snapshot, JSON, a GLB model for other 3D tools, or a WebM recording where the browser supports it. The contribution park can be saved as SVG, GIF or PNG.

<img src="./assets/divider.svg" alt="" width="100%"/>

## Deploy your own

### Vercel

1. Fork this repository and import it in Vercel. Leave the root directory as it is.
2. Add `GITHUB_TOKEN` as a Production environment variable.
3. Deploy, then open `/api/health`. It reports `healthy` when the token is set.

> [!IMPORTANT]
> Share the project's main domain, such as `your-project.vercel.app`. Addresses with a random part in the middle belong to a single deployment and can ask visitors to sign in to Vercel. If your main domain asks too, change **Settings → Deployment Protection**.

More in the [deployment guide](docs/DEPLOYMENT.md).

### Docker

```bash
cp .env.example .env          # then set GITHUB_TOKEN
docker compose up -d --build
```

Open **http://localhost:8088**, or set `HOST_PORT` to use another port. More in the [self-hosting guide](docs/SELF_HOSTING.md).

<img src="./assets/divider.svg" alt="" width="100%"/>

## How it works

```mermaid
flowchart LR
  U(["GitHub username"]) --> W["Web app<br/>React and Three.js"]
  W --> A["API<br/>Hono"]
  A --> C["GitHub client<br/>and cache"]
  C --> GH[("GitHub API")]
  C --> N["Data normalizer"]
  N --> E["City engine"]
  E --> A
  E --> S["SVG, GIF and PNG<br/>renderer"]
  S --> R(["Your profile README"])
  A -.-> DB[("Neon PostgreSQL<br/>optional")]

  classDef sign fill:#00583f,stroke:#ffffff,color:#ffffff,stroke-width:2px;
  classDef gold fill:#f2b705,stroke:#14231e,color:#14231e;
  classDef blue fill:#2450b2,stroke:#ffffff,color:#ffffff;
  class W,A,C,N,E,S sign;
  class U,R gold;
  class GH,DB blue;
```

The city engine is plain TypeScript with no React or Three.js in it, so the website, the API, the command line tool and the GitHub Action all build the same city.

### Opening a city

A 3D city takes time to prepare, so GitCity shows a 2D city you can already use while that happens.

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant Web as Web app
  participant API
  participant GitHub
  participant Worker as Background worker

  You->>Web: Open /city/username
  par City data
    Web->>API: Request the city
    alt Not in the cache
      API->>GitHub: Profile, repositories, calendar
      GitHub-->>API: Public data
    end
    API-->>Web: City model
  and 3D shaders
    Web->>Worker: Prepare the 3D scene
  end
  Web-->>You: 2D city, ready to click
  Worker-->>Web: Shaders compiled
  Web-->>You: Fades into the 3D city
  Note over Web,API: An open city checks for new data every 10 minutes
```

<details>
<summary><b>What keeps it smooth</b></summary>

<br/>

- **Shaders compile in the background.** A worker prepares them ahead of time, so the page stays responsive.
- **Few draw calls.** Buildings are merged by district and share one material. Trees, cars and people are drawn as instances.
- **Detail follows distance.** Balconies and rooftop equipment appear only up close.
- **Resolution adapts.** If the frame rate stays low, the scene renders at a lower resolution.
- **Nothing runs without a reason.** Hidden tabs pause, and with motion off, frames are drawn only when something changes.
- **Code arrives when needed.** The 3D scene, effects and model export load separately.

The [performance notes](docs/PERFORMANCE.md) have the details.

</details>

### Built with

| Part | Tools |
| --- | --- |
| Interface | React 19, TypeScript, Vite 8, Tailwind CSS 4, Framer Motion, Radix UI |
| 3D | Three.js, React Three Fiber, Drei, custom shaders |
| Data | TanStack Query, Zustand, Zod |
| Server | Hono, Octokit, GitHub GraphQL and REST, optional Neon PostgreSQL with Drizzle |
| Quality | Vitest, Playwright, axe, ESLint |
| Delivery | pnpm workspaces, GitHub Actions, Docker, Vercel |

<details>
<summary><b>Project structure</b></summary>

```text
GitCity/
├── apps/web/                 Website: landing page, city explorer, export studio
│   └── src/
│       ├── components/       Interface, with landing/ and explorer/ parts
│       ├── scene/            The live 3D city and the 2D city
│       ├── workers/          Background shader preparation
│       └── assets/           Fonts, landing film, theme stills, shader lists
├── packages/
│   ├── shared-types/         Types and schemas used everywhere
│   ├── github-client/        GitHub GraphQL and REST, with caching
│   ├── data-normalizer/      GitHub data to one consistent shape
│   ├── city-engine/          Data to city: districts, buildings, park
│   ├── achievements/         Milestone rules
│   ├── theme-sdk/            Ten themes and theme validation
│   ├── renderer-3d/          Street plan, architecture, shaders, camera, light
│   ├── renderer-svg/         SVG, GIF and PNG images
│   ├── api-server/           API for Node.js and Vercel
│   └── cli/                  Command line tool
├── themes/                   Custom theme example and template
├── api/                      Vercel entry point
├── assets/                   Images in this README
├── docs/                     Guides
├── scripts/                  Repository checks, scene capture, README images
├── tests/                    Unit, integration and browser tests
└── action.yml                GitHub Action
```

</details>

### Privacy

GitCity reads public GitHub data only and never asks for access to private repositories. It has no trackers, and the GitHub token stays on the server. Read the [privacy notes](docs/PRIVACY.md).

<img src="./assets/divider.svg" alt="" width="100%"/>

## API

| Request | Returns |
| --- | --- |
| `GET /api/health` | `200` when a token is set, `503` when it is missing |
| `GET /api/v1/city/:username?theme=emerald` | The full city model |
| `GET /api/v1/profile/:username` | Profile |
| `GET /api/v1/repositories/:username` | Public repositories |
| `GET /api/v1/contributions/:username?year=YYYY` | Calendar, totals and streaks |
| `GET /api/v1/timeline/:username` | Growth over time |
| `GET /api/v1/achievements/:username` | Milestones and progress |
| `GET /api/v1/compare?left=A&right=B` | Two cities side by side |
| `GET /api/v1/themes` | The built-in themes |
| `GET /api/v1/demo` | The demo city |
| `GET /api/svg/skyline?username=U` | Animated 3D contribution image |
| `GET /api/svg/contribution-park/animated?username=U` | Animated contribution park |
| `GET /api/export/contribution-park?username=U&format=gif` | GIF, PNG or SVG file |

Try one now:

```bash
curl "https://gitcity-nu.vercel.app/api/v1/demo"
```

The [API guide](docs/API.md) lists every endpoint and option.

## Command line

```bash
pnpm install
pnpm --filter @gitcity/cli... build

# See the themes
node packages/cli/dist/bin.js themes list

# Save a contribution image (needs no GitHub data)
node packages/cli/dist/bin.js export --demo --format skyline --theme github-dark --output skyline.svg

# Save someone's city
node packages/cli/dist/bin.js export --username octocat --theme emerald --format svg --output city.svg

# Check your own theme
node packages/cli/dist/bin.js validate-theme ./themes/sakura/theme.json
```

<img src="./assets/divider.svg" alt="" width="100%"/>

## Development

| Command | What it does |
| --- | --- |
| `pnpm dev` | Builds the packages, then runs the website and API |
| `pnpm build` | Builds everything for production |
| `pnpm test` | Unit and integration tests |
| `pnpm test:e2e` | Browser and accessibility tests. First run `pnpm exec playwright install chromium` |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript checks |
| `pnpm format:check` | Security and policy checks |
| `node scripts/capture-scene-assets.mjs` | Refreshes the shader lists that keep the first load fast. Run it after `pnpm build` when the 3D scene changes. Add `previews` to redraw the theme stills |

Contributions are welcome. Create a branch, make your change, and open a pull request once these pass:

```bash
pnpm lint && pnpm build && pnpm typecheck && pnpm test
```

### Next up

- [ ] Custom `.glb` landmark packs for themes
- [ ] Optional WebGPU renderer
- [ ] Community gallery of published cities

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `pnpm` is not found, or the version is wrong | Run `corepack enable` and reopen the terminal |
| The calendar, commits or pull requests are not available | Set `GITHUB_TOKEN` in `.env` and restart `pnpm dev` |
| The website opens but no city loads | Another program may be using port 8080. Set a free one, such as `PORT=8787`, in `.env` and restart |
| The city feels slow | Choose **Low** or **Battery saver** under quality, at the bottom of the dock |
| Only the 2D city appears | The browser has no WebGL2. Update it, or turn on hardware acceleration |
| A README image looks old | GitHub caches images. Give it a few minutes |
| Visitors are asked to sign in to Vercel | Link to the project's main domain, as explained under [Vercel](#vercel) |

There is more in the [troubleshooting guide](docs/TROUBLESHOOTING.md).

**Good to know:** GitHub does not share past star or fork counts, so the timeline is rebuilt from creation dates and the contribution calendar, and says so.

## Guides

[Architecture](docs/ARCHITECTURE.md) | [City engine](docs/CITY_ENGINE.md) | [Themes](docs/THEMES.md) | [API](docs/API.md) | [Performance](docs/PERFORMANCE.md) | [Deployment](docs/DEPLOYMENT.md) | [Self-hosting](docs/SELF_HOSTING.md) | [Privacy](docs/PRIVACY.md) | [Troubleshooting](docs/TROUBLESHOOTING.md)

<img src="./assets/divider.svg" alt="" width="100%"/>

<div align="center">

Released under the [MIT License](LICENSE). The interface uses the Overpass typeface, under the SIL Open Font License. Surface textures are credited in [CREDITS.md](apps/web/public/textures/city/CREDITS.md).

**If you like your city, [give GitCity a star](https://github.com/LoganthP/GitCity).** At ten, its building gets a star on the roof.

[**Build your city**](https://gitcity-nu.vercel.app)

</div>
