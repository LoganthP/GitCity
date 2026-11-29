# GitCity Theme SDK (`@gitcity/theme-sdk`)

Themes are declarative JSON manifests validated with Zod (`ThemeManifestSchema`). Community themes never execute arbitrary JavaScript.

## Creating a Custom Theme

1. Copy `themes/_template/theme.json` to `themes/my-theme/theme.json`.
2. Customize `id`, `name`, `palette`, `buildingDefaults`, `environment`, and `lighting`.
3. Validate with the GitCity CLI:

```bash
node packages/cli/dist/bin.js validate-theme ./themes/my-theme
```

## Asset Security Rules

- Asset paths must be relative (no `..`, leading `/`, or URLs).
- Allowed extensions: `.glb`, `.gltf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`.
- Maximum asset size per entry: 3 MB (`3,145,728` bytes).
