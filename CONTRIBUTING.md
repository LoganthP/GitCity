# Contributing to GitCity

Thank you for helping build **GitCity — GitHub Contribution Universe**!

## Development Setup

```bash
pnpm install
cp .env.example .env
pnpm dev
```

## Verification Before Opening a PR

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

## Good Areas to Contribute

- **Community Themes**: Copy `themes/_template/theme.json`, customize palettes/lighting, and validate via `gitcity validate-theme ./themes/your-theme`.
- **Procedural Landmarks & District Details**: Extend `packages/city-engine` and `apps/web/src/scene` with deterministic, instanced geometry.
- **Accessibility & Localization**: Improve keyboard navigation, screen-reader labels, and color contrast.
