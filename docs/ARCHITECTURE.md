# GitCity Architecture

GitCity follows a layered monorepo design where all domain models, procedural generation, SVG rendering, and achievements live in framework-independent packages shared by the web app, Hono backend, and CLI.

## Package Dependency Graph

```mermaid
flowchart TB
  Shared["@gitcity/shared-types"]
  Theme["@gitcity/theme-sdk"]
  GH["@gitcity/github-client"]
  Norm["@gitcity/data-normalizer"]
  Ach["@gitcity/achievements"]
  Engine["@gitcity/city-engine"]
  R3D["@gitcity/renderer-3d"]
  RSVG["@gitcity/renderer-svg"]
  API["@gitcity/api-server"]
  CLI["@gitcity/cli"]
  Web["@gitcity/web"]

  Theme --> Shared
  GH --> Shared
  Norm --> Shared
  Norm --> GH
  Ach --> Shared
  Engine --> Shared
  Engine --> Theme
  Engine --> Ach
  R3D --> Shared
  R3D --> Theme
  RSVG --> Shared
  RSVG --> Theme
  API --> Engine
  API --> Norm
  API --> GH
  API --> RSVG
  API --> Ach
  API --> Theme
  CLI --> Engine
  CLI --> Norm
  CLI --> GH
  CLI --> RSVG
  CLI --> Theme
  Web --> Engine
  Web --> Norm
  Web --> R3D
  Web --> RSVG
  Web --> Theme
```

## Request & Caching Flow

```mermaid
sequenceDiagram
  participant Client as Web / README / CLI
  participant API as Hono API Gateway
  participant Cache as In-Memory TTL Cache
  participant GitHub as GitHub GraphQL / REST

  Client->>API: GET /api/v1/city/:username?theme=sakura
  API->>Cache: Lookup (username, year, mode)
  alt Fresh Cache Hit
    Cache-->>API: Cached Raw Dataset
  else Cache Miss or Stale Refresh
    API->>GitHub: GraphQL Profile + Calendar + Paginated Repos
    GitHub-->>API: Validated Payload (or Rate-Limit / Error)
    API->>Cache: Store bounded entry (TTL 30m)
  end
  API->>API: Normalize + Generate Deterministic CityModel
  API-->>Client: JSON Response + ETag + Cache-Control
```

## 3D Scene

`@gitcity/renderer-3d` holds everything that does not need React; `apps/web/src/scene` turns it into a live scene.

| Module | Responsibility |
|---|---|
| `urban/layout.ts` | Deterministic urban plan around the `CityModel`: boulevard, avenues routed between buildings, blocks, waterfront, planting, traffic lanes |
| `urban/architecture.ts` | One generated model per repository, plus neutral scenery variants |
| `urban/props.ts` | Trees, vehicles, cranes, bridge, monuments and street furniture |
| `urban/materials.ts` | City, terrain, sky, water and precipitation shaders; per-building state texture |
| `urban/ground-texture.ts` | Paints the street plan and light pools |
| `cinematic.ts` | Time of day + weather → light rig, and blending between two rigs |
| `camera.ts` | Presets, tours and eased camera flights |

Repository data still comes only from the `CityModel`: height, footprint, position, language colour, stars, forks, pull requests, issues, activity and archive state map to the same buildings as before. Scenery (surrounding blocks, traffic, trees) carries no GitHub meaning, has neutral colours and is not clickable; switching off **Decorations** removes the surrounding blocks and trees.
