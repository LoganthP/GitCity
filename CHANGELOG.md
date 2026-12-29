# Changelog

All notable changes to GitCity will be documented in this file.

## [Unreleased]

### Changed
- **Cinematic 3D city.** The explorer now renders a complete urban environment around the same GitHub data:
  - Every repository gets its own generated building: eleven contemporary silhouettes plus dedicated architecture for the Sakura, Neon, Voxel, Cosmic, Medieval, Tropical, Winter, Minimalist and Blueprint themes, with rooms behind lit windows, balconies, rooftop plant and language-coloured light lines.
  - Boulevard, avenues, crossings, waterfront, bridge, hills, trees, street lighting and neutral surrounding blocks. Scenery is not clickable and disappears with **Decorations** off.
  - Traffic on real lanes, pedestrians, elevated trains, ferries, slewing tower cranes, wind turbines, swaying trees and a working fountain.
  - Blended time of day and weather: moving clouds, stars, wet reflective streets, settling snow.
  - Opening flight, eased camera moves, spline tours with a true street-level cruise, and a pavement-height first-person view.
- Low and Battery presets use a lighter shading path; High and Ultra add ambient occlusion and planar water reflections. Render resolution adapts to sustained frame rate.
- The building style option in **Customize** now changes the 3D buildings (it previously had no effect there).
- GLB export bakes windows and streets into textures and leaves out sky, water and particles.

### Added
- `@react-three/postprocessing` / `postprocessing`, loaded only by Balanced and above.
- Five CC0 surface scans from Poly Haven (`apps/web/public/textures/city`).

## [1.2.0] - 2026-11-28

### Added
- **Animated 3D Contribution Skyline** (`/api/svg/skyline`, CLI `--format skyline`, `@gitcity/renderer-svg` `renderContributionSkylineToSvg`): GitHub-style isometric contribution graph with Contributions (total, best day, average) and Streaks (longest, current) cards, looping wave animation, automatic light/dark palette, and a click-through link to `/city/<username>`.
- GitHub Action inputs `skyline_output_path`, `skyline_theme`, `skyline_animation`; repo workflow `.github/workflows/gitcity-readme.yml` regenerates README assets every 6 hours and commits only on change.
- README Embed Studio "3D Skyline (Live)" snippet (now the default) and a 6-hourly workflow template.
- Open city pages re-poll GitHub data every 10 minutes and on tab focus.

### Fixed
- Top-down / orthographic views were covered by giant labels (drei `<Html distanceFactor>` scales by camera zoom); labels now use a lightweight `SceneLabel` with consistent sizing.
- `removeChild` crash when leaving the 3D scene (switching to 2D, navigating home) caused by per-label React roots.
- Switching 2D → 3D left the explorer stuck on the 2D fallback (intentional WebGL context loss was treated as a GPU failure).
- Mini-map and animation panel covered the bottom of the camera toolbar (fullscreen, hide UI, 2D/3D, quality).
- Copy buttons silently failed on non-HTTPS deployments; added a fallback and an explicit error message.
- Header/landing "GitHub" and "Contribute" links and the generated workflow pointed at a non-existent `gitcity/gitcity` repo (configurable via `VITE_GITCITY_REPO` / `VITE_GITCITY_ACTION_REF`).
- The Node server now loads `.env` automatically, so `GITHUB_TOKEN` works in `pnpm dev`; missing `/assets/*` files return 404 instead of the HTML shell.
- Vercel function imports the compiled `@gitcity/api-server` package.

## [1.1.0] - 2026-11-28

### Fixed
- Unified centralized 3D camera controller (`CameraRig` + `@gitcity/renderer-3d` camera math) with dynamic `THREE.Box3` scene bounds, responsive perspective/orthographic zoom clamping, safe focus framing, `ResizeObserver` aspect tracking, and theme-change pose preservation.
- Isolated pointer/wheel/touch propagation across all floating overlays (`uiOverlayIsolationProps`), added live refresh cooldown countdown, `fullscreenchange` synchronization, and non-overlapping responsive layout.
- Added `.dockerignore`, aligned `Dockerfile` `ENV PORT=8080`, and added `PUBLIC_APP_URL` support for production README Markdown generation.

### Added
- **Contribution Calendar Park 2.0**: multi-layer terraced diorama, tile caps, milestone beacons, perimeter trees, month markers, interactive hover tooltips, and wave/construction/chronological animations.
- **Animated README Embed Studio & Exports**: live animated SVG (`/api/svg/contribution-park/animated`), looping GIF89a (`/api/export/contribution-park?format=gif`), static SVG fallback (`/api/svg/contribution-park`), PNG export, CLI `--park` support, and updated daily GitHub Action (`action.yml`).
- **3D Visual Transformation**: procedural window facade textures, stepped skyscraper tiers, rooftop gardens/antennas, theme-specific rooftops & world props, roundabout & elevated rail train, road vehicles, waterway boats, plaza pedestrians, dynamic 6-phase day/night cycle, 8 Catmull-Rom cinematic tours, mini-map, Hide UI mode, and Animation Control Center.

## [1.0.0] - 2026-11-28

### Added
- Monorepo architecture with `apps/web` and 9 modular packages (`shared-types`, `theme-sdk`, `github-client`, `data-normalizer`, `city-engine`, `achievements`, `renderer-svg`, `renderer-3d`, `api-server`, `cli`).
- Real GitHub GraphQL + REST fallback integration with cursor pagination, caching, and rate-limit recovery.
- Deterministic procedural city generator with 11 technology districts, Contribution Calendar Park, energy towers, and large-profile aggregation (1,000+ repositories).
- Interactive Three.js / React Three Fiber 3D explorer with instanced rendering, on-demand idle frame loop, and 2D SVG/Canvas fallback.
- 10 built-in architectural themes plus declarative Theme SDK.
- Timeline reconstruction, side-by-side city comparison, GitCity achievements, customization studio, and SVG/PNG/JSON/GLB/WebM exports.
- GitHub README SVG endpoint (`/api/svg`), reusable GitHub Action (`action.yml`), Docker & Vercel deployment configs, and comprehensive automated tests.
