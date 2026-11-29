/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** GitHub Action reference used in generated README workflows, e.g. "LoganthP/gitcity@main". */
  readonly VITE_GITCITY_ACTION_REF?: string;
  /** GitHub repository (owner/name) linked from the header icon. */
  readonly VITE_GITCITY_REPO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
