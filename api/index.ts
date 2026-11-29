import { handle } from 'hono/vercel';
// Import the compiled workspace package (built by `pnpm build`) so the Vercel function bundler
// resolves plain JavaScript instead of cross-package TypeScript sources.
import { createApp } from '@gitcity/api-server';

const app = createApp();

export const GET = handle(app);
export const POST = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
export const OPTIONS = handle(app);
