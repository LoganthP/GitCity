/** Source repository for this GitCity deployment (override with VITE_GITCITY_REPO at build time). */
export const GITCITY_REPO: string = import.meta.env.VITE_GITCITY_REPO ?? 'LoganthP/gitcity';
export const GITCITY_REPO_URL = `https://github.com/${GITCITY_REPO}`;
/** GitHub Action reference used in generated README workflows. */
export const GITCITY_ACTION_REF: string = import.meta.env.VITE_GITCITY_ACTION_REF || `${GITCITY_REPO}@main`;
