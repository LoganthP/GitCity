# City surface textures

Source: [Poly Haven](https://polyhaven.com) — licensed CC0 1.0 (public domain).

| File | Poly Haven asset |
|---|---|
| `asphalt.webp` | [`clean_asphalt`](https://polyhaven.com/a/clean_asphalt) |
| `pavers.webp` | [`concrete_pavers_02`](https://polyhaven.com/a/concrete_pavers_02) |
| `grass.webp` | [`sparse_grass`](https://polyhaven.com/a/sparse_grass) |
| `concrete.webp` | [`concrete_wall_006`](https://polyhaven.com/a/concrete_wall_006) |
| `brick.webp` | [`red_brick_03`](https://polyhaven.com/a/red_brick_03) |

Each 1K scan was downsampled to 512 px and channel-packed so one texture carries a whole surface:
`R,G` = OpenGL tangent-space normal XY, `B` = albedo luminance relative to its mean (0.5 = mean).
Colour comes from the active GitCity theme, so all themes share the same five files.
