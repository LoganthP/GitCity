# Procedural City Engine (`@gitcity/city-engine`)

The procedural engine is pure, deterministic TypeScript with zero dependencies on React or Three.js.

## Determinism & Stable Refreshes

- Uses FNV-1a string hashing and a Mulberry32 PRNG keyed on `username:engineVersion` (or an explicit `seed`).
- Districts are ordered by a fixed canonical `sectorOrder` and arranged concentrically around the central civic plaza.
- Within each district, repositories are sorted oldest-first by `createdAt`, then by stable GitHub node `id`, so newly created repositories append at the outer ring without shifting existing buildings.

## Data-to-Architecture Mapping

| GitHub Metric | City Representation | Notes |
|---|---|---|
| Public repositories | Individual buildings | Clustered beyond `aggregationThreshold` (default 350) for 1,000+ repo profiles |
| Default-branch commits | Building height (`log1p`) | Neutral baseline with `activityDataAvailable: false` when unavailable |
| Primary language & topics | District placement & color | Never inferred solely from repository name |
| Stars received | Rotating rooftop star monuments (tiers 1–3) | Tiers at 10, 100, and 1,000 stars |
| Forks received | Annexe pavilions around the base | Logarithmic count capped at 6 |
| Pull requests | Tower crane beside the building | Shown when open/merged PR count > 0 |
| Open issues | Amber service pylon | Shown when open issue count > 0 |
| Longest & current streaks | Central energy towers | Scaled logarithmically by streak length |
| Contribution calendar | 53×7 Contribution Calendar Park | Interactive raised tiles with daily count metadata |
| Archived repositories | Muted historical patina | Distinct desaturated material |
