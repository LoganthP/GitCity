# Performance Engineering

## How the 3D city stays cheap

- **One material, few draw calls.** Every facade, roof, vehicle, tree and lamp uses a single "city material". A vertex attribute says which surface a triangle is (curtain wall, brick, foliage, lamp…), so whole districts render in one call. The demo city takes 53 draw calls per frame on the Low preset (previously 150).
- **Merged repository models.** Each repository has its own generated model. Models are merged per district into a massing batch and a detail batch; hovering, selecting and the timeline only rewrite a few texels of a small state texture.
- **Instanced scenery.** Surrounding blocks (14 models), trees, lamps, benches, vehicles, pedestrians, cranes and calendar tiles are `InstancedMesh` batches.
- **Level of detail.** Balconies, fins, fire escapes and rooftop plant live in the detail batch and are culled beyond the preset's `lodDistance`. Forest trees always use the light model. Profiles above 260 buildings keep massing only.
- **Streets are one texture.** The street plan is painted once into a mask; the terrain shader turns it into asphalt, paving, kerbs and markings. Street-light pools are baked, so hundreds of lamps cost no light sources.
- **Box picking.** Raycasts test an invisible `InstancedMesh` of boxes, never the detailed models.
- **No React work per frame.** Animation mutates refs, uniforms and instance matrices only.
- **Fitted shadows.** The shadow frustum follows the view distance and is refreshed every *n*-th frame per preset.
- **Adaptive resolution.** Sustained low frame rates lower the render resolution in steps, with a cool-down and a remembered ceiling so it does not oscillate.
- **On-demand idle loop.** With motion switched off, frames are only drawn when something changes. Hidden tabs pause.
- **Code splitting.** The 3D scene, post-processing and GLB export are separate chunks. Battery and Low never download post-processing or the surface scans.
- **Resource disposal.** Every component disposes the geometries, textures, materials and render targets it created.

## Quality presets

| | Battery | Low | Balanced | High | Ultra |
|---|---|---|---|---|---|
| Shading | Lambert | Lambert | PBR | PBR | PBR |
| Interiors, scanned detail | – | – | ✓ | ✓ | ✓ |
| Shadow map | – | – | 1024 | 2048 | 4096 |
| Bloom, filmic grade | – | – | ✓ | ✓ | ✓ |
| Ambient occlusion | – | – | – | ✓ | ✓ |
| Planar water reflections | – | – | – | 768 px | 1280 px |
| Vehicles / pedestrians | 0 / 0 | 26 / 0 | 60 / 70 | 100 / 150 | 150 / 260 |

Browsers without GPU acceleration (SwiftShader, llvmpipe, Microsoft Basic Render) get an economy variant of Battery and Low.

## Measuring

Run `pnpm build` to inspect chunk sizes under `apps/web/dist/assets/`. The live frame rate is shown in the appearance menu of the city explorer.
