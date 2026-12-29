import * as THREE from 'three';

export type SurfaceTextureName = 'asphalt' | 'pavers' | 'grass' | 'concrete' | 'brick';

export type SurfaceTextures = Record<SurfaceTextureName, THREE.Texture>;

const NAMES: SurfaceTextureName[] = ['asphalt', 'pavers', 'grass', 'concrete', 'brick'];

/** Neutral 1×1 stand-in (flat normal, mean luminance) so the city renders before — or without — the scans. */
function placeholder(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/**
 * Streams the channel-packed Poly Haven surface scans. The scene never waits for them:
 * `onReady` fires per texture so callers can swap the placeholder in place.
 */
export function loadSurfaceTextures(
  baseUrl: string,
  onReady: (name: SurfaceTextureName, texture: THREE.Texture) => void,
): { textures: SurfaceTextures; dispose: () => void } {
  const owned: THREE.Texture[] = [];
  let disposed = false;
  const textures = {} as SurfaceTextures;
  const loader = new THREE.TextureLoader();
  for (const name of NAMES) {
    const stub = placeholder();
    owned.push(stub);
    textures[name] = stub;
    loader.load(
      `${baseUrl}${name}.webp`,
      (texture) => {
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 8;
        // Data, not colour: normals + luminance must stay linear.
        texture.colorSpace = THREE.NoColorSpace;
        owned.push(texture);
        textures[name] = texture;
        onReady(name, texture);
      },
      undefined,
      () => {
        // Offline or blocked: the neutral placeholder keeps every surface valid.
      },
    );
  }
  return {
    textures,
    dispose: () => {
      disposed = true;
      for (const t of owned) t.dispose();
    },
  };
}
