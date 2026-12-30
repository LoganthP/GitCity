import type { QualityPreset } from '@gitcity/renderer-3d';

/**
 * Same rule as `recommendQualityPreset` in @gitcity/renderer-3d (a unit test keeps them equal).
 * Importing the original would pull three.js into the first page load just to pick a string.
 */
export function initialQualityPreset(isMobile: boolean, hardwareConcurrency = 4): QualityPreset {
  if (isMobile || hardwareConcurrency <= 2) return 'low';
  return hardwareConcurrency <= 6 ? 'balanced' : 'high';
}
