import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { SURFACE } from '@gitcity/renderer-3d';

const GLAZED = new Set<number>([
  SURFACE.curtainGlass,
  SURFACE.punched,
  SURFACE.ribbon,
  SURFACE.fins,
  SURFACE.shoji,
  SURFACE.cyber,
  SURFACE.storefront,
  SURFACE.diagrid,
  SURFACE.blueprint,
  SURFACE.brick,
]);

/** One facade bay: wall colour comes from the vertices, the pane is baked darker. */
function facadeTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#4d5a66';
  ctx.fillRect(10, 12, 44, 38);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The live scene draws windows and streets in shaders, which GLB cannot carry. For the export those
 * surfaces are temporarily swapped for baked textures, and sky / water / particles are left out.
 */
export async function exportSceneToGlb(root: THREE.Object3D): Promise<Blob> {
  const undo: Array<() => void> = [];
  const temporary: Array<{ dispose: () => void }> = [];
  const windows = facadeTexture();
  if (windows) temporary.push(windows);
  const converted = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const materials = new Map<THREE.Material, THREE.Material>();

  root.traverse((obj) => {
    if (obj.userData.glbExclude && obj.visible) {
      obj.visible = false;
      undo.push(() => {
        obj.visible = true;
      });
      return;
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const bake = obj.userData.bakeAlbedo as (() => THREE.Texture | null) | undefined;
    if (bake) {
      const map = bake();
      const original = mesh.material;
      const flat = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
      mesh.material = flat;
      temporary.push(flat);
      if (map) temporary.push(map);
      const { userData } = obj;
      obj.userData = {};
      undo.push(() => {
        mesh.material = original;
        obj.userData = userData;
      });
      return;
    }

    const data = mesh.geometry.getAttribute('aCity');
    if (!data) return;
    let geometry = converted.get(mesh.geometry);
    if (!geometry) {
      geometry = new THREE.BufferGeometry();
      geometry.setIndex(mesh.geometry.index);
      for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, mesh.geometry.getAttribute(name));
      const uv = (mesh.geometry.getAttribute('uv') as THREE.BufferAttribute).clone();
      for (let i = 0; i < uv.count; i += 1) {
        // Plain surfaces sample the solid white corner of the facade texture.
        if (!GLAZED.has(Math.round(data.getX(i)))) uv.setXY(i, 0.02, 0.02);
      }
      geometry.setAttribute('uv', uv);
      converted.set(mesh.geometry, geometry);
      temporary.push(geometry);
    }
    const originalGeometry = mesh.geometry;
    const originalMaterial = mesh.material as THREE.Material;
    let material = materials.get(originalMaterial);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ vertexColors: true, map: windows, roughness: 0.6, metalness: 0.1 });
      materials.set(originalMaterial, material);
      temporary.push(material);
    }
    mesh.geometry = geometry;
    mesh.material = material;
    undo.push(() => {
      mesh.geometry = originalGeometry;
      mesh.material = originalMaterial;
    });
  });

  try {
    const result = await new GLTFExporter().parseAsync(root, { binary: true });
    return result instanceof ArrayBuffer
      ? new Blob([result], { type: 'model/gltf-binary' })
      : new Blob([JSON.stringify(result)], { type: 'model/gltf+json' });
  } finally {
    for (const fn of undo.reverse()) fn();
    for (const t of temporary) t.dispose();
  }
}
