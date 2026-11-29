# Performance Engineering

## Implemented Optimizations

- **Instanced Rendering**: Buildings, rooftops, star monuments, and 371+ Calendar Park tiles are rendered via `THREE.InstancedMesh` batches rather than individual React/Three meshes.
- **On-Demand Idle Frame Loop**: `<Canvas frameloop="demand" />` eliminates idle GPU spinning when the user is not orbiting, flying over, walking in first-person, or running weather animations.
- **Visibility Pausing**: Animation loops pause automatically when `document.hidden` is true.
- **Route & Bundle Splitting**: `LazyCityScene3D` is code-split via `React.lazy`, keeping `three` and `@react-three/*` out of the initial landing page bundle (`three-vendor` chunk).
- **Large Profile Aggregation**: Profiles exceeding the building threshold aggregate tail repositories per district while reporting exact `representedRepositories` counts.
- **Quality Presets**: `battery`, `low`, `balanced`, `high`, and `ultra` control DPR, shadow map resolution, antialiasing, and bounded particle counts, with automatic hardware/mobile recommendation.
- **Resource Disposal**: `disposeObject3D` cleans up geometries and materials when unmounting or switching cities.

## Measuring Production Bundle & Runtime

Run `pnpm build` to inspect actual generated Vite chunk sizes under `apps/web/dist/assets/`.
