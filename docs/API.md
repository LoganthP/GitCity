# GitCity API Reference

All endpoints return a standardized JSON envelope (except `/api/svg`, which returns `image/svg+xml`):

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "uuid",
    "dataSource": "github_graphql",
    "fetchedAt": "2026-11-28T12:00:00.000Z",
    "cached": false,
    "stale": false
  }
}
```

Failed requests always return an appropriate `4xx` or `5xx` HTTP status code with `success: false` and a structured `error: { code, message }`.

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Returns HTTP `200` when `GITHUB_TOKEN` is configured, or HTTP `503` (`degraded`) when missing; reports optional DB connectivity without exposing secrets. |
| `GET` | `/api/v1/themes` | Lists all validated built-in theme manifests. |
| `GET` | `/api/v1/demo` | Returns the explicitly labeled Demonstration Mode city, achievements, and timeline. |
| `GET` | `/api/v1/profile/:username` | Normalized GitHub user profile metadata. |
| `GET` | `/api/v1/repositories/:username` | Paginated public repositories and truncation status. |
| `GET` | `/api/v1/contributions/:username?year=YYYY` | Contribution calendar days, totals, and streaks. |
| `GET` | `/api/v1/city/:username?theme=emerald&year=YYYY&refresh=true` | Full deterministic `CityModel` with ETag and `Cache-Control`. |
| `GET` | `/api/v1/timeline/:username?year=YYYY` | Reconstructed monthly growth timeline from repo creation dates and calendar records. |
| `GET` | `/api/v1/achievements/:username?year=YYYY` | Evaluated GitCity achievements with unlock conditions and progress. |
| `GET` | `/api/v1/compare?left=USER1&right=USER2&theme=emerald` | Side-by-side aligned city comparison. |
| `GET` | `/api/v1/config` | Public runtime metadata (`version`, `publicAppUrl`, `defaultTheme`, `githubConfigured`, `githubAppConfigured`, `githubAppSlug`). |
| `GET` | `/api/v1/contribution-park/:username?year=YYYY` | Normalized isometric Contribution Calendar Park dataset, month markers, and streaks. |
| `GET` | `/api/svg?username=USER&theme=emerald&width=900&height=480&stats=true&angle=isometric` | GitHub-proxy-safe `image/svg+xml` skyline with XML escaping and `default-src 'none'` CSP. |
| `GET` | `/api/svg/contribution-park?username=USER&theme=emerald&width=960&height=240` | Static SVG fallback of the isometric Contribution Calendar Park. |
| `GET` | `/api/svg/contribution-park/animated?username=USER&theme=emerald&animation=wave&width=960&height=240` | Declarative CSS-animated isometric Contribution Calendar Park SVG (zero scripts). |
| `GET` | `/api/svg/skyline?username=USER&theme=auto&animation=wave&width=900` | Animated GitHub-style 3D contribution skyline card (totals, best day, average, streaks) for profile READMEs; links to `/city/USER`. `theme=auto\|github\|github-dark\|<theme-id>`, `animation=wave\|rise\|none`. |
| `GET` | `/api/export/contribution-park?username=USER&format=gif&layout=skyline\|park&theme=emerald&width=960&height=240` | Cached contribution exporter supporting `format=gif\|png\|svg\|animated-svg` and `layout=park\|skyline`. |
| `GET` | `/api/auth/github/login?returnTo=/city/USER` | Starts GitHub App OAuth flow with CSRF state cookie (`gitcity_oauth_state`). |
| `GET` | `/api/auth/github/callback` | Exchanges OAuth code, verifies signed-in user, and stores encrypted `HttpOnly` cookie session (`gitcity_gh_session`). |
| `POST` | `/api/auth/github/logout` | Clears the encrypted GitHub App session cookie. |
| `GET` | `/api/v1/github/profile-repo` | Reports connection status, `<login>/<login>` public repository availability, default branch, write permissions, and workflow presence. |
| `POST` | `/api/v1/github/publish/preview` | Validates public HTTPS `cityUrl` and returns exact repo, asset paths, marked `README.md` block diff, and optional workflow YAML. |
| `POST` | `/api/v1/github/publish/commit` | Renders chosen assets, updates `README.md` inside `<!-- GITCITY:START --> ... <!-- GITCITY:END -->`, and writes all files in a single commit (or Pull Request when `commitMode: "pull_request"`). |

The skyline and animated park SVG endpoints accept `background=system` for light/dark switching in the browser. Use `require_calendar=true` to return a calendar access error when data is unavailable.

### Optional Neon PostgreSQL Persistence Endpoints

When `DATABASE_URL` is configured:

- `POST /api/v1/cities` — Publishes a custom city snapshot and returns a one-time `editToken`.
- `GET /api/v1/cities/:id` — Fetches a published city snapshot by UUID.
- `PATCH /api/v1/cities/:id` — Updates snapshot (`Authorization: Bearer <editToken>` required).
- `DELETE /api/v1/cities/:id` — Deletes snapshot (`Authorization: Bearer <editToken>` required).

When `DATABASE_URL` is unset, these endpoints return HTTP `503` (`DB_UNAVAILABLE`) while all core endpoints continue working normally.
