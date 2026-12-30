import type { QualityPreset } from '@gitcity/renderer-3d';

/**
 * Same rule as `recommendQualityPreset` in @gitcity/renderer-3d (a unit test keeps them equal).
 * Importing the original would pull three.js into the first page load just to pick a string.
 */
export function initialQualityPreset(isMobile: boolean, hardwareConcurrency = 4, integratedGpu = false): QualityPreset {
  if (isMobile || hardwareConcurrency <= 2) return 'low';
  // Many cores say nothing about the graphics chip: on integrated ones High cannot reach 60 fps.
  return hardwareConcurrency <= 6 || integratedGpu ? 'balanced' : 'high';
}

/** Graphics built into the processor, going by the name the driver reports. */
export function isIntegratedGpuName(name: string): boolean {
  if (/\bArc\b|NVIDIA|GeForce|Radeon (RX|Pro)/i.test(name)) return false;
  return /Intel|Iris|UHD|HD Graphics|Radeon(\(TM\))? (Vega \d+ )?Graphics|Adreno|Mali/i.test(name);
}

export function detectIntegratedGpu(): boolean {
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return isIntegratedGpuName(name);
  } catch {
    return false;
  }
}
