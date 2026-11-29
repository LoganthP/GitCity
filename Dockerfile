# Multi-stage Dockerfile for GitCity (Frontend + Hono API Server)
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.23.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json ./apps/web/
COPY packages/achievements/package.json ./packages/achievements/
COPY packages/api-server/package.json ./packages/api-server/
COPY packages/city-engine/package.json ./packages/city-engine/
COPY packages/cli/package.json ./packages/cli/
COPY packages/data-normalizer/package.json ./packages/data-normalizer/
COPY packages/github-client/package.json ./packages/github-client/
COPY packages/renderer-3d/package.json ./packages/renderer-3d/
COPY packages/renderer-svg/package.json ./packages/renderer-svg/
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/theme-sdk/package.json ./packages/theme-sdk/
RUN pnpm install --frozen-lockfile

FROM deps AS build
ARG VITE_GITCITY_ACTION_REF
COPY . .
RUN pnpm build

FROM node:22-alpine AS runner
RUN corepack enable && corepack prepare pnpm@12.23.0 --activate
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

RUN addgroup -S gitcity && adduser -S gitcity -G gitcity

COPY --from=build /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/apps/web/package.json ./apps/web/package.json

USER gitcity
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.status === 200 || r.status === 503 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "packages/api-server/dist/node.js"]
