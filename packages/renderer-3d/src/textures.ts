import * as THREE from 'three';
import type { ThemeManifest } from '@gitcity/theme-sdk';

const textureCache = new Map<string, { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture }>();

/**
 * Generates crisp procedural architectural window/facade diffuse + emissive textures
 * cached per theme ID so hundreds of instanced buildings share a single GPU texture pair.
 */
export function getBuildingFacadeTextures(theme: ThemeManifest): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;

  const existing = textureCache.get(theme.id);
  if (existing) return existing;

  const size = 256;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d');

  if (!dCtx || !eCtx) return null;

  // Diffuse neutral base (multiplied by per-instance language/building color)
  dCtx.fillStyle = '#EFEFEF';
  dCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const cols = theme.id === 'voxel' ? 4 : 6;
  const rows = theme.id === 'voxel' ? 6 : 10;
  const cellW = size / cols;
  const cellH = size / rows;

  const style = theme.buildingDefaults.styleVariant;

  for (let r = 0; r < rows; r += 1) {
    // Architectural floor slab / cornice band
    dCtx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    dCtx.fillRect(0, r * cellH, size, style === 'blueprint_wire' ? 2 : 3);

    for (let c = 0; c < cols; c += 1) {
      const padX = style === 'voxel_block' ? 6 : 5;
      const padY = style === 'voxel_block' ? 6 : 5;
      const wx = c * cellW + padX;
      const wy = r * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 2;

      // Deterministic pseudo-random lit window pattern
      const lit = ((r * 13 + c * 7 + r * c) % 5) !== 0;

      if (style === 'cyber_monolith' || style === 'blueprint_wire') {
        dCtx.fillStyle = lit ? '#D8F3FF' : '#8094B0';
        dCtx.fillRect(wx, wy, ww, wh * 0.68);
        if (lit) {
          eCtx.fillStyle = theme.palette.windowLit;
          eCtx.fillRect(wx, wy, ww, wh * 0.55);
        }
        // Horizontal neon trim line every 3 floors
        if (r % 3 === 0) {
          eCtx.fillStyle = theme.palette.accent;
          eCtx.fillRect(0, r * cellH, size, 3);
        }
      } else if (style === 'pagoda_spire') {
        // Shoji wood lattice screen
        dCtx.fillStyle = lit ? '#FFF5DC' : '#C9B39C';
        dCtx.fillRect(wx, wy, ww, wh);
        dCtx.strokeStyle = 'rgba(90, 56, 38, 0.45)';
        dCtx.lineWidth = 2;
        dCtx.strokeRect(wx, wy, ww, wh);
        if (lit) {
          eCtx.fillStyle = theme.palette.windowLit;
          eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      } else if (style === 'castle_keep') {
        // Stone blocks + arched arrow-slit/lancet windows
        dCtx.fillStyle = (r + c) % 2 === 0 ? '#E3DED4' : '#D4CEC3';
        dCtx.fillRect(c * cellW, r * cellH, cellW - 1, cellH - 1);
        dCtx.fillStyle = lit ? '#FFD88A' : '#4A433B';
        dCtx.fillRect(wx + ww * 0.25, wy + 2, ww * 0.5, wh - 2);
        if (lit) {
          eCtx.fillStyle = theme.palette.windowLit;
          eCtx.fillRect(wx + ww * 0.28, wy + 3, ww * 0.44, wh - 4);
        }
      } else {
        // Modern curtain glass / stepped office / coastal / chalet windows
        dCtx.fillStyle = lit ? '#E2F2F8' : '#9EB3C2';
        dCtx.fillRect(wx, wy, ww, wh);
        dCtx.fillStyle = 'rgba(255,255,255,0.28)';
        dCtx.fillRect(wx, wy, ww * 0.35, wh);
        if (lit) {
          eCtx.fillStyle = theme.palette.windowLit;
          eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const entry = { map, emissiveMap };
  textureCache.set(theme.id, entry);
  return entry;
}
