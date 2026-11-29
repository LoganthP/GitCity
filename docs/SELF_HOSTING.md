# Self-Hosting Guide (Docker)

GitCity ships with a multi-stage `Dockerfile` (non-root `gitcity` user, health check, static SPA served by the Hono Node server) and `docker-compose.yml`.

## Quick Start

```bash
cp .env.example .env
# Edit .env and add GITHUB_TOKEN
docker compose up -d --build
```

The full-stack application runs at `http://localhost:8080`.

## Health Check

```bash
curl -i http://localhost:8080/api/health
```

- Returns HTTP `200` (`status: "healthy"`) when `GITHUB_TOKEN` is configured.
- Returns HTTP `503` (`status: "degraded"`) when `GITHUB_TOKEN` is missing (REST fallback remains operational for basic public profiles).

## Optional: GitHub App Publishing ("Add to GitHub Profile")

To enable one-click publishing into a user's `<username>/<username>` profile repository:

1. Create a GitHub App with **Repository permissions**:
   - **Contents**: Read & write
   - **Pull requests**: Read & write (for branch-protected profile repos)
   - **Workflows**: Read & write (optional; required only if users enable `.github/workflows/gitcity.yml` from the UI)
   - **Metadata**: Read-only
2. Set the App **Callback URL** to `<PUBLIC_APP_URL>/api/auth/github/callback` (and `http://localhost:8088/api/auth/github/callback` for local Docker testing).
3. Configure `.env`:
   ```env
   PUBLIC_APP_URL=https://your-gitcity-domain.example.com
   GITHUB_APP_CLIENT_ID=Iv1.xxxxxxxxxxxx
   GITHUB_APP_CLIENT_SECRET=xxxxxxxxxxxx
   GITHUB_APP_SLUG=your-github-app-slug
   GITHUB_OAUTH_SESSION_SECRET=<32-byte random secret>
   ```
4. User OAuth tokens are stored exclusively inside an AES-256-GCM encrypted `HttpOnly` cookie and are never written to browser `localStorage` or client JavaScript.

## Caching & GitHub Camo Behavior

Live SVG endpoints (`/api/svg/skyline`, `/api/svg/contribution-park/animated`) respect `CACHE_TTL_SECONDS` (default `1800`s) and re-fetch real contribution calendars automatically after expiry. When embedded in a GitHub `README.md`, GitHub proxies remote images through `camo.githubusercontent.com`, which applies its own edge caching on top of upstream headers. For deterministic commits under your direct control, use **Animated SVG (Repository bundle)** or **Animated GIF** with `.github/workflows/gitcity.yml`.
