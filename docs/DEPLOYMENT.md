# Deploy GitCity to Vercel

## 1. Import the GitCity source repository

Push the extracted GitCity project to its own GitHub repository. The repository root should contain `vercel.json`, `api/`, `apps/`, `packages/`, and `pnpm-lock.yaml`.

In Vercel, choose **Add New → Project** and import that source repository. Select **Other** as the framework preset and leave **Root Directory** at the repository root. Use the settings supplied by `vercel.json`.

| Setting | Value |
| --- | --- |
| Install Command | `pnpm install --frozen-lockfile` |
| Build Command | `pnpm -r --workspace-concurrency=1 build` |
| Output Directory | `apps/web/dist` |

The config routes `/api/*` to the Hono serverless function and serves the Vite application at paths such as `/city/LoganthP` and `/demo`.

## 2. Set Production environment variables

In the project’s **Settings → Environment Variables**, select the **Production** environment.

| Variable | Value |
| --- | --- |
| `GITHUB_TOKEN` | GitHub token with access to the contribution calendar. Required for real profiles. |
| `PUBLIC_APP_URL` | Optional canonical HTTPS Production domain. Set it after Vercel assigns the domain and redeploy if you add or change it. |
| `ALLOWED_ORIGINS` | Optional trusted web origins for cross-origin API access. |
| `CACHE_TTL_SECONDS` | Optional. Defaults to `1800`. |
| `MAX_REPOSITORIES` | Optional. Defaults to `1000`. |
| `DEFAULT_THEME` | Optional. Defaults to `emerald`. |
| `DATABASE_URL` | Optional Neon URL for published snapshots. |

Deploy and copy the **Production domain** from Vercel. Use the public domain listed under Production.

## 3. Verify the Live SVG and copy the README embed

Open these URLs in a private browser window, substituting the Production domain and GitHub username.

```text
https://YOUR-PROJECT.vercel.app/api/health
https://YOUR-PROJECT.vercel.app/api/svg/skyline?demo=true&background=system
https://YOUR-PROJECT.vercel.app/api/svg/skyline?username=YOUR_USERNAME&background=system&require_calendar=true
```

The health endpoint should report GitHub authentication configured. The demo URL should show an SVG. The username URL should show the real contribution calendar. A deployment login page means the address is protected, a 404 indicates a route or deploy issue, and a calendar error points to the production token or profile access.

In GitCity, select **Export → Animated Contribution Park → Live SVG from deployed GitCity**. Enter the Production URL, pick your export settings, and use **Open Image URL** to check the generated image. Copy the Markdown into the root `README.md` of your profile repository. Choose **System (browser theme)** under Background for an adaptive SVG.

The Live SVG reflects changes as the server and GitHub image proxy caches expire. Repository-hosted SVGs use the separate optional GitHub workflow in the export panel.

## Vercel references

- [Deploying a Git repository](https://vercel.com/docs/git)
- [Project settings](https://vercel.com/docs/project-configuration/project-settings)
- [Deployment Protection](https://vercel.com/docs/deployment-protection)
