import type { CityLandmark } from '@gitcity/shared-types';
import type { ThemeManifest } from '@gitcity/theme-sdk';
import * as THREE from 'three';
import {
  circlePolygon,
  GeometryBuilder,
  mixRgb,
  rgb,
  scaleRgb,
  SURFACE,
  type Color3,
} from './geometry-builder.js';
import { bridgeDeckHeight, type BridgeSpec } from './layout.js';
import { offsetPath, samplePath, seededRandom, type Vec2 } from './math.js';

const WHITE: Color3 = [1, 1, 1];
const STEEL: Color3 = [0.42, 0.44, 0.47];
const DARK: Color3 = [0.045, 0.05, 0.055];

export type TreeStyle = ThemeManifest['environment']['treeStyle'];

function leafBlob(
  b: GeometryBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  detail: number,
  rng: () => number,
  center: THREE.Vector3,
): void {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) {
      k = 0.8 + rng() * 0.38;
      seen.set(key, k);
    }
    v.multiplyScalar(k);
    v.y *= 0.86;
    pos.setXYZ(i, v.x + x, v.y + y, v.z + z);
    // Normals radiate from the crown centre: reads as soft foliage rather than facets.
    const n = new THREE.Vector3(v.x + x, v.y + y, v.z + z).sub(center).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  b.append(g);
}

/** One reusable tree. `detail` 0 is the distant LOD, 1 the street-level version. */
export function buildTreeGeometry(style: TreeStyle, detail: 0 | 1, variant = 0): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const rng = seededRandom(`tree:${style}:${variant}`);
  b.seed = variant * 0.31;
  const sides = detail ? 6 : 4;
  if (style === 'pine') {
    b.surface(SURFACE.bark, [0.13, 0.085, 0.055]);
    b.cylinder(0, 0, 0, 0.055, 0.5, sides, { topScale: 0.7, cap: false });
    b.surface(SURFACE.foliage, WHITE);
    const tiers = detail ? 5 : 3;
    for (let i = 0; i < tiers; i += 1) {
      const t = i / tiers;
      b.cone(0, 0.26 + t * 1.25, 0, 0.5 * (1 - t * 0.72), 0.62 * (1 - t * 0.35), detail ? 9 : 6);
    }
    return b.build();
  }
  if (style === 'palm') {
    b.surface(SURFACE.bark, [0.28, 0.2, 0.13]);
    let px = 0;
    for (let i = 0; i < 5; i += 1) {
      const nx = px + 0.035 * i;
      b.beam([px, i * 0.32, 0], [nx, (i + 1) * 0.32, 0], 0.09 - i * 0.008);
      px = nx;
    }
    b.surface(SURFACE.foliage, WHITE);
    const fronds = detail ? 9 : 6;
    for (let f = 0; f < fronds; f += 1) {
      const a = (f / fronds) * Math.PI * 2 + rng() * 0.4;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const lift = 0.16 + rng() * 0.12;
      const at = (t: number, side: number): [number, number, number] => {
        const w = 0.11 * Math.sin(Math.min(1, t + 0.18) * Math.PI) * side;
        return [px + dx * t * 0.82 - dz * w, 1.6 + lift * 4 * t * (0.75 - t) - Math.abs(side) * 0.03, dz * t * 0.82 + dx * w];
      };
      for (let s = 0; s < 3; s += 1) {
        const t0 = s / 3;
        const t1 = (s + 1) / 3;
        for (const side of [1, -1]) {
          const q = [at(t0, 0), at(t1, 0), at(t1, side), at(t0, side)] as const;
          b.quad(q[0], q[1], q[2], q[3]);
          b.quad(q[3], q[2], q[1], q[0]);
        }
      }
    }
    return b.build();
  }
  if (style === 'voxel') {
    b.surface(SURFACE.bark, [0.24, 0.15, 0.08]);
    b.box(0, 0, 0, 0.16, 0.6, 0.16);
    b.surface(SURFACE.foliage, WHITE);
    b.box(0, 0.5, 0, 0.82, 0.5, 0.82);
    b.box(0, 1, 0, 0.5, 0.34, 0.5);
    return b.build();
  }
  if (style === 'crystal') {
    b.surface(SURFACE.metal, [0.2, 0.24, 0.3]);
    b.cylinder(0, 0, 0, 0.2, 0.1, 6);
    b.surface(SURFACE.accentLight, WHITE);
    for (let i = 0; i < 4; i += 1) {
      const a = rng() * Math.PI * 2;
      const r = i === 0 ? 0 : 0.13;
      const h = i === 0 ? 1.4 : 0.5 + rng() * 0.5;
      b.prism(circlePolygon(0.09, 5, Math.cos(a) * r, Math.sin(a) * r), 0.08, 0.08 + h * 0.7, { topScale: 1.25, cap: false });
      b.prism(circlePolygon(0.112, 5, Math.cos(a) * r, Math.sin(a) * r), 0.08 + h * 0.7, 0.08 + h, { topScale: 0.01, cap: false });
    }
    return b.build();
  }
  // Deciduous and cherry trees.
  const sakura = style === 'sakura';
  b.surface(SURFACE.bark, sakura ? [0.1, 0.06, 0.055] : [0.15, 0.11, 0.08]);
  b.cylinder(0, 0, 0, 0.065, 0.72, detail ? sides : 3, { topScale: 0.6, cap: false });
  if (detail) {
    b.beam([0, 0.55, 0], [0.24, 0.95, 0.1], 0.045);
    b.beam([0, 0.5, 0], [-0.22, 0.92, -0.12], 0.045);
  }
  b.surface(SURFACE.foliage, WHITE);
  const center = new THREE.Vector3(0, 0.95, 0);
  const blobs: Array<[number, number, number, number]> = detail
    ? [
        [0, 1.22, 0, 0.42],
        [0.3, 1.0, 0.12, 0.32],
        [-0.27, 1.02, -0.14, 0.34],
        [0.02, 0.98, -0.3, 0.29],
        [-0.06, 1.0, 0.31, 0.3],
      ]
    : [
        [0.05, 1.16, 0, 0.52],
        [-0.12, 0.98, -0.06, 0.44],
      ];
  blobs.forEach(([x, y, z, r], i) => {
    // Only the crown top and front mass need the finer mesh; the rest is mostly hidden.
    const level = detail && i < 2 ? 1 : 0;
    leafBlob(b, x + (rng() - 0.5) * 0.08, y * (sakura ? 0.92 : 1), z + (rng() - 0.5) * 0.08, r * (detail && !level ? 1.08 : 1), level, rng, center);
  });
  return b.build();
}

export function buildLampGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.metal, DARK);
  b.cylinder(0, 0, 0, 0.05, 0.12, 6);
  b.cylinder(0, 0.1, 0, 0.022, 1.36, 5, { topScale: 0.7 });
  b.beam([0, 1.44, 0], [0, 1.5, 0.34], 0.026);
  b.box(0, 1.47, 0.36, 0.075, 0.035, 0.2);
  b.surface(SURFACE.lamp, rgb('#ffcf8a'), 1.6);
  b.box(0, 1.452, 0.36, 0.06, 0.018, 0.17);
  return b.build();
}

export function buildBenchGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.3, 0.17, 0.09]);
  b.box(0, 0.09, 0, 0.5, 0.025, 0.13);
  b.box(0, 0.14, -0.07, 0.5, 0.09, 0.018);
  b.surface(SURFACE.metal, DARK);
  b.box(-0.2, 0, 0, 0.025, 0.09, 0.12);
  b.box(0.2, 0, 0, 0.025, 0.09, 0.12);
  return b.build();
}

/** Vehicles point towards +z. */
export function buildCarGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.paint, WHITE);
  b.prism(rectXZ(0.34, 0.82), 0.06, 0.17, { floors: 1, topScale: 0.97, capKind: SURFACE.paint, bottom: true });
  b.surface(SURFACE.darkGlass, DARK);
  b.prism(rectXZ(0.31, 0.46, -0.04), 0.17, 0.265, { floors: 1, topScale: 0.76, capKind: SURFACE.paint, capColor: WHITE });
  wheels(b, 0.155, 0.25, 0.055);
  headlights(b, 0.11, 0.41, 0.115);
  return b.build();
}

export function buildVanGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.paint, WHITE);
  b.box(0, 0.07, -0.08, 0.38, 0.38, 0.86);
  b.prism(rectXZ(0.37, 0.3, 0.48), 0.07, 0.2, { floors: 1, capKind: SURFACE.paint });
  b.surface(SURFACE.darkGlass, DARK);
  b.prism(rectXZ(0.35, 0.28, 0.46), 0.2, 0.36, { floors: 1, topScale: 0.82 });
  wheels(b, 0.17, 0.34, 0.065);
  headlights(b, 0.12, 0.63, 0.14, -0.51);
  return b.build();
}

export function buildBusGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.paint, WHITE);
  b.box(0, 0.08, 0, 0.44, 0.16, 1.9);
  b.surface(SURFACE.storefront, [0.12, 0.13, 0.14]);
  b.box(0, 0.24, 0, 0.43, 0.17, 1.88, { bay: 0.22 });
  b.surface(SURFACE.paint, WHITE);
  b.box(0, 0.41, 0, 0.44, 0.07, 1.9);
  b.surface(SURFACE.metal, STEEL);
  b.box(0, 0.48, -0.35, 0.26, 0.04, 0.5);
  wheels(b, 0.2, 0.62, 0.075);
  headlights(b, 0.15, 0.955, 0.17);
  return b.build();
}

function rectXZ(w: number, d: number, cz = 0): Vec2[] {
  return [
    { x: -w / 2, z: cz + d / 2 },
    { x: w / 2, z: cz + d / 2 },
    { x: w / 2, z: cz - d / 2 },
    { x: -w / 2, z: cz - d / 2 },
  ];
}

function wheels(b: GeometryBuilder, x: number, z: number, r: number): void {
  b.surface(SURFACE.solid, [0.02, 0.02, 0.022]);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const g = new THREE.CylinderGeometry(r, r, 0.05, 8);
      g.rotateZ(Math.PI / 2);
      g.translate(sx * x, r, sz * z);
      b.append(g);
    }
  }
}

function headlights(b: GeometryBuilder, x: number, z: number, y: number, back = -z): void {
  for (const s of [-1, 1]) {
    b.surface(SURFACE.lamp, [1, 0.93, 0.78], 2.4);
    b.box(s * x, y, z, 0.07, 0.035, 0.015);
    b.surface(SURFACE.lamp, [1, 0.05, 0.03], 1.4);
    b.box(s * x, y, back, 0.07, 0.03, 0.015);
  }
}

/** Soft light pool projected on the road in front of each vehicle. */
export function buildHeadlightPoolGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1.0, 2.3);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.045, 1.55);
  return g;
}

export function buildPedestrianGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.05, 0.06, 0.09]);
  // `extra` marks the swinging legs for the walk cycle.
  b.extra = 1;
  b.box(-0.026, 0, 0, 0.036, 0.15, 0.042);
  b.extra = -1;
  b.box(0.026, 0, 0, 0.036, 0.15, 0.042);
  b.surface(SURFACE.paint, WHITE);
  b.prism(rectXZ(0.105, 0.062), 0.14, 0.275, { floors: 1, topScale: 1.12, capKind: SURFACE.paint });
  b.extra = -1;
  b.box(-0.07, 0.14, 0, 0.026, 0.12, 0.034);
  b.extra = 1;
  b.box(0.07, 0.14, 0, 0.026, 0.12, 0.034);
  b.surface(SURFACE.solid, [0.42, 0.26, 0.17]);
  b.dome(0, 0.3, 0, 0.033, 1.1, 2, 6);
  b.surface(SURFACE.solid, [0.06, 0.04, 0.03]);
  b.box(0, 0.272, 0, 0.05, 0.034, 0.05);
  return b.build();
}

export function buildCraneMastGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const yellow = rgb('#e2a52b');
  b.surface(SURFACE.solid, [0.3, 0.3, 0.3]);
  b.box(0, 0, 0, 0.5, 0.12, 0.5);
  b.surface(SURFACE.solid, yellow);
  // Unit-height lattice mast; instances stretch it to the building height.
  const r = 0.085;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * r, 0, sz * r, 0.02, 1, 0.02);
  const cells = 16;
  for (let i = 0; i < cells; i += 1) {
    const y0 = i / cells;
    const y1 = (i + 1) / cells;
    const f = i % 2 ? 1 : -1;
    b.beam([-r * f, y0, r], [r * f, y1, r], 0.012);
    b.beam([-r * f, y0, -r], [r * f, y1, -r], 0.012);
    b.beam([r, y0, -r * f], [r, y1, r * f], 0.012);
    b.beam([-r, y0, -r * f], [-r, y1, r * f], 0.012);
  }
  return b.build();
}

export function buildCraneJibGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const yellow = rgb('#e2a52b');
  b.surface(SURFACE.solid, yellow);
  b.box(0, 0, 0, 0.26, 0.14, 0.26);
  b.surface(SURFACE.darkGlass, DARK);
  b.box(0.17, -0.02, 0.1, 0.15, 0.17, 0.15);
  b.surface(SURFACE.solid, yellow);
  const reach = 3.1;
  const h = 0.16;
  for (const z of [-0.06, 0.06]) b.beam([-1.1, 0.12, z], [reach, 0.12, z], 0.022);
  b.beam([0, 0.12 + h, 0], [reach, 0.12 + h * 0.5, 0], 0.022);
  for (let i = 0; i < 14; i += 1) {
    const x0 = (i / 14) * reach;
    const x1 = ((i + 0.5) / 14) * reach;
    const x2 = ((i + 1) / 14) * reach;
    b.beam([x0, 0.12, 0.06], [x1, 0.12 + h * 0.75, 0], 0.011);
    b.beam([x1, 0.12 + h * 0.75, 0], [x2, 0.12, -0.06], 0.011);
  }
  b.beam([0, 0.12, 0], [0, 0.72, 0], 0.045);
  b.beam([0, 0.72, 0], [reach * 0.72, 0.26, 0], 0.01);
  b.beam([0, 0.72, 0], [-1.0, 0.13, 0], 0.01);
  b.surface(SURFACE.solid, [0.36, 0.36, 0.35]);
  b.box(-0.98, -0.14, 0, 0.26, 0.26, 0.2);
  b.surface(SURFACE.metal, DARK);
  b.beam([reach * 0.66, 0.12, 0], [reach * 0.66, -0.85, 0], 0.008);
  b.surface(SURFACE.solid, [0.55, 0.28, 0.14]);
  b.box(reach * 0.66, -1.0, 0, 0.34, 0.13, 0.16);
  b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
  b.box(reach, 0.2, 0, 0.05, 0.05, 0.05);
  b.box(0, 0.73, 0, 0.05, 0.05, 0.05);
  return b.build();
}

export function buildFerryGeometry(accent: Color3): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.86, 0.87, 0.86]);
  const hull: Vec2[] = [
    { x: -0.42, z: 0.8 },
    { x: 0, z: 1.75 },
    { x: 0.42, z: 0.8 },
    { x: 0.4, z: -1.5 },
    { x: -0.4, z: -1.5 },
  ];
  b.prism(hull, 0, 0.32, { floors: 1, topScale: 1.1, capKind: SURFACE.solid, capColor: [0.34, 0.24, 0.16] });
  b.surface(SURFACE.solid, accent);
  b.prism(hull, 0.02, 0.09, { floors: 1, topScale: 1.04, cap: false });
  b.surface(SURFACE.storefront, [0.8, 0.82, 0.82]);
  b.box(0, 0.32, -0.3, 0.64, 0.28, 1.7, { bay: 0.24, capKind: SURFACE.solid });
  b.box(0, 0.6, -0.15, 0.5, 0.2, 0.9, { bay: 0.2, capKind: SURFACE.solid });
  b.surface(SURFACE.metal, STEEL);
  b.box(0, 0.8, -0.35, 0.02, 0.42, 0.02);
  b.surface(SURFACE.lamp, rgb('#ffe0ad'), 1.5);
  b.box(0, 1.2, -0.35, 0.05, 0.05, 0.05);
  return b.build();
}

export function buildSailboatGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.8, 0.8, 0.78]);
  b.prism([{ x: -0.16, z: 0.2 }, { x: 0, z: 0.62 }, { x: 0.16, z: 0.2 }, { x: 0.13, z: -0.5 }, { x: -0.13, z: -0.5 }], 0, 0.14, { floors: 1, topScale: 1.12, capColor: [0.4, 0.27, 0.16], capKind: SURFACE.solid });
  b.surface(SURFACE.metal, STEEL);
  b.box(0, 0.14, 0.06, 0.018, 1.45, 0.018);
  b.surface(SURFACE.solid, [0.92, 0.92, 0.88]);
  b.triangle([0, 0.26, 0.02], [0.05, 0.28, -0.5], [0, 1.52, 0.04]);
  b.triangle([0.05, 0.28, -0.5], [0, 0.26, 0.02], [0, 1.52, 0.04]);
  b.triangle([0, 0.22, 0.55], [-0.03, 0.26, 0.1], [0, 1.3, 0.07]);
  b.triangle([-0.03, 0.26, 0.1], [0, 0.22, 0.55], [0, 1.3, 0.07]);
  return b.build();
}

export function buildTrainCarGeometry(accent: Color3): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.82, 0.84, 0.85]);
  b.box(0, 0, 0, 0.48, 0.16, 1.7);
  b.surface(SURFACE.storefront, [0.1, 0.11, 0.12]);
  b.box(0, 0.16, 0, 0.47, 0.2, 1.68, { bay: 0.28 });
  b.surface(SURFACE.solid, accent);
  b.box(0, 0.07, 0, 0.495, 0.045, 1.71);
  b.surface(SURFACE.solid, [0.82, 0.84, 0.85]);
  b.prism(rectXZ(0.48, 1.7), 0.36, 0.45, { floors: 1, topScale: 0.84, capKind: SURFACE.solid });
  return b.build();
}

/** Elevated guideway: a continuous beam with piers, following a closed path. */
export function buildGuidewayGeometry(path: Vec2[], height: number, theme: ThemeManifest): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const concrete = mixRgb([0.5, 0.5, 0.49], rgb(theme.palette.buildingSecondary), 0.3);
  const n = path.length;
  const left = offsetPath(path, -0.2, true);
  const right = offsetPath(path, 0.2, true);
  b.surface(SURFACE.solid, concrete);
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const l0 = left[i]!;
    const l1 = left[j]!;
    const r0 = right[i]!;
    const r1 = right[j]!;
    const y1 = height;
    const y0 = height - 0.2;
    b.quad([l0.x, y1, l0.z], [r0.x, y1, r0.z], [r1.x, y1, r1.z], [l1.x, y1, l1.z]);
    b.quad([r0.x, y0, r0.z], [l0.x, y0, l0.z], [l1.x, y0, l1.z], [r1.x, y0, r1.z]);
    b.quad([r0.x, y1, r0.z], [r0.x, y0, r0.z], [r1.x, y0, r1.z], [r1.x, y1, r1.z]);
    b.quad([l0.x, y0, l0.z], [l0.x, y1, l0.z], [l1.x, y1, l1.z], [l1.x, y0, l1.z]);
  }
  for (const p of samplePath(path, 6.2, true)) {
    b.surface(SURFACE.solid, concrete);
    b.cylinder(p.x, 0, p.z, 0.12, height - 0.2, 8, { topScale: 0.85, cap: false });
    b.surface(SURFACE.lamp, rgb(theme.palette.windowLit), 0.8);
    b.box(p.x, height - 0.24, p.z, 0.1, 0.03, 0.1);
  }
  return b.build();
}

export function buildBridgeGeometry(bridge: BridgeSpec, theme: ThemeManifest): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const steel = mixRgb(rgb('#b9bec2'), rgb(theme.palette.accent), 0.28);
  const deck: Color3 = [0.085, 0.09, 0.095];
  const n = 36;
  const hw = bridge.width / 2;
  const at = (t: number): [number, number] => {
    const x = bridge.x1 + (bridge.x2 - bridge.x1) * t;
    return [x, bridgeDeckHeight(bridge, x)];
  };
  for (let i = 0; i < n; i += 1) {
    const [xa, ya] = at(i / n);
    const [xb, yb] = at((i + 1) / n);
    const zn = bridge.z + hw;
    const zf = bridge.z - hw;
    b.surface(SURFACE.solid, deck);
    b.quad([xa, ya + 0.04, zn], [xb, yb + 0.04, zn], [xb, yb + 0.04, zf], [xa, ya + 0.04, zf]);
    b.surface(SURFACE.solid, steel);
    b.quad([xa, ya - 0.2, zn], [xb, yb - 0.2, zn], [xb, yb + 0.14, zn], [xa, ya + 0.14, zn]);
    b.quad([xb, yb - 0.2, zf], [xa, ya - 0.2, zf], [xa, ya + 0.14, zf], [xb, yb + 0.14, zf]);
    b.quad([xa, ya - 0.2, zf], [xb, yb - 0.2, zf], [xb, yb - 0.2, zn], [xa, ya - 0.2, zn]);
    if (i % 2 === 0) {
      b.surface(SURFACE.solid, [0.75, 0.76, 0.74]);
      b.quad([xa, ya + 0.05, bridge.z + 0.03], [xb, yb + 0.05, bridge.z + 0.03], [xb, yb + 0.05, bridge.z - 0.03], [xa, ya + 0.05, bridge.z - 0.03]);
    }
  }
  const towers = [0.27, 0.73];
  const towerTop = bridge.deckHeight + 4.6;
  for (const t of towers) {
    const [x, y] = at(t);
    b.surface(SURFACE.solid, scaleRgb(steel, 0.95));
    for (const s of [-1, 1]) {
      b.prism([
        { x: x - 0.17, z: bridge.z + s * (hw + 0.14) + 0.13 },
        { x: x + 0.17, z: bridge.z + s * (hw + 0.14) + 0.13 },
        { x: x + 0.17, z: bridge.z + s * (hw + 0.14) - 0.13 },
        { x: x - 0.17, z: bridge.z + s * (hw + 0.14) - 0.13 },
      ], -2.4, towerTop, { floors: 1, topScale: 0.75, capKind: SURFACE.solid });
    }
    b.box(x, y + 1.7, bridge.z, 0.2, 0.2, bridge.width + 0.3);
    b.box(x, towerTop - 0.35, bridge.z, 0.18, 0.24, bridge.width + 0.3);
    b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
    for (const s of [-1, 1]) b.box(x, towerTop, bridge.z + s * (hw + 0.14), 0.08, 0.08, 0.08);
  }
  // Main cables, hangers and the string of cable lights.
  const cableY = (t: number): number => {
    const [, y] = at(t);
    if (t < towers[0]!) {
      const k = t / towers[0]!;
      return y + 0.15 + (towerTop - 0.1 - y - 0.15) * k * k;
    }
    if (t > towers[1]!) {
      const k = (1 - t) / (1 - towers[1]!);
      return y + 0.15 + (towerTop - 0.1 - y - 0.15) * k * k;
    }
    const k = (t - 0.5) / (0.5 - towers[0]!);
    return bridge.deckHeight + 0.5 + (towerTop - 0.6 - bridge.deckHeight) * k * k;
  };
  const segs = 44;
  for (const s of [-1, 1]) {
    const z = bridge.z + s * (hw + 0.14);
    for (let i = 0; i < segs; i += 1) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const [x0, y0] = at(t0);
      const [x1] = at(t1);
      b.surface(SURFACE.metal, steel);
      b.beam([x0, cableY(t0), z], [x1, cableY(t1), z], 0.045);
      if (i % 2 === 0) b.beam([x0, y0 + 0.1, z], [x0, cableY(t0), z], 0.014);
      if (i % 2 === 1) {
        b.surface(SURFACE.lamp, rgb('#ffe2b0'), 1.5);
        b.box(x0, cableY(t0) + 0.02, z, 0.05, 0.05, 0.05);
      }
    }
  }
  return b.build();
}

/** Quay wall, coping stone and railing along a shoreline. */
export function buildQuayGeometry(shores: Vec2[][], theme: ThemeManifest): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const stone = mixRgb(rgb('#a7a196'), rgb(theme.palette.groundSecondary), 0.2);
  shores.forEach((shore, si) => {
    const inner = offsetPath(shore, -1.5);
    const rail = offsetPath(shore, -0.22);
    for (let i = 0; i < shore.length - 1; i += 1) {
      const a = shore[i]!;
      const c = shore[i + 1]!;
      const ia = inner[i]!;
      const ic = inner[i + 1]!;
      const y = 0.05;
      b.surface(SURFACE.solid, stone);
      b.quad([a.x, -2.6, a.z], [c.x, -2.6, c.z], [c.x, y, c.z], [a.x, y, a.z], 0, 0, 2, 2);
      b.quad([a.x, y, a.z], [c.x, y, c.z], [ic.x, y, ic.z], [ia.x, y, ia.z]);
      const near = Math.abs(a.x) < 75 && Math.abs(a.z) < 80;
      if (!near || si > 0) continue;
      const ra = rail[i]!;
      const rc = rail[i + 1]!;
      b.surface(SURFACE.metal, [0.1, 0.11, 0.12]);
      b.beam([ra.x, 0.27, ra.z], [rc.x, 0.27, rc.z], 0.018);
      b.beam([ra.x, 0.17, ra.z], [rc.x, 0.17, rc.z], 0.01);
      b.box(ra.x, 0.05, ra.z, 0.02, 0.22, 0.02);
      b.box((ra.x + rc.x) / 2, 0.05, (ra.z + rc.z) / 2, 0.02, 0.22, 0.02);
    }
  });
  return b.build();
}

export function buildTurbineTowerGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.82, 0.84, 0.85]);
  b.cylinder(0, -1, 0, 0.26, 9.6, 10, { topScale: 0.5 });
  b.box(0, 8.5, 0, 0.36, 0.34, 0.9);
  b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
  b.box(0, 8.86, -0.2, 0.12, 0.12, 0.12);
  return b.build();
}

export function buildTurbineRotorGeometry(): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.86, 0.88, 0.89]);
  for (let i = 0; i < 3; i += 1) {
    const g = new THREE.CylinderGeometry(0.035, 0.17, 4.3, 4);
    g.scale(1, 1, 0.3);
    g.translate(0, 2.2, 0);
    g.rotateZ((i / 3) * Math.PI * 2);
    b.append(g);
  }
  const hub = new THREE.SphereGeometry(0.2, 8, 6);
  b.append(hub);
  return b.build();
}

export function buildLighthouseGeometry(accent: Color3): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  b.surface(SURFACE.solid, [0.45, 0.43, 0.4]);
  b.cylinder(0, -0.6, 0, 1.6, 0.9, 14, { topScale: 0.86 });
  for (let i = 0; i < 5; i += 1) {
    b.surface(SURFACE.solid, i % 2 ? accent : [0.86, 0.85, 0.82]);
    const r0 = 0.62 - i * 0.055;
    b.cylinder(0, 0.3 + i * 0.95, 0, r0, 0.95, 16, { topScale: (r0 - 0.055) / r0, cap: false });
  }
  b.surface(SURFACE.metal, DARK);
  b.cylinder(0, 5.02, 0, 0.52, 0.08, 16, { bottom: true });
  b.surface(SURFACE.lamp, rgb('#fff0c4'), 3);
  b.cylinder(0, 5.1, 0, 0.24, 0.5, 12);
  b.surface(SURFACE.solid, accent);
  b.cone(0, 5.6, 0, 0.4, 0.42, 12);
  return b.build();
}

/** Achievement monuments: one sculpture per landmark kind from the achievements engine. */
export function buildLandmarkGeometry(landmarks: CityLandmark[], theme: ThemeManifest): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const gold = rgb('#d9a441');
  const stone = mixRgb(rgb('#b5afa4'), rgb(theme.palette.buildingSecondary), 0.25);
  for (const lm of landmarks) {
    const yaw = -Math.atan2(lm.position.z, lm.position.x) + Math.PI / 2;
    b.place(lm.position.x, 0, lm.position.z, yaw);
    b.surface(SURFACE.solid, stone);
    b.cylinder(0, 0, 0, 0.78, 0.12, 16);
    b.cylinder(0, 0.12, 0, 0.58, 0.14, 16);
    b.surface(SURFACE.lamp, rgb('#ffdca0'), 0.9);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      b.box(Math.cos(a) * 0.68, 0.12, Math.sin(a) * 0.68, 0.06, 0.035, 0.06);
    }
    b.surface(SURFACE.metal, gold);
    switch (lm.kind) {
      case 'arch': {
        const seg = 14;
        for (let i = 0; i < seg; i += 1) {
          const a0 = (i / seg) * Math.PI;
          const a1 = ((i + 1) / seg) * Math.PI;
          b.beam([Math.cos(a0) * 0.46, 0.26 + Math.sin(a0) * 1.75, 0], [Math.cos(a1) * 0.46, 0.26 + Math.sin(a1) * 1.75, 0], 0.13);
        }
        break;
      }
      case 'spire':
        for (let i = 0; i < 9; i += 1) {
          b.prism(circlePolygon(0.27 - i * 0.026, 5).map((p) => rotate(p, i * 0.24)), 0.26 + i * 0.26, 0.26 + (i + 1) * 0.26, {
            floors: 1,
            twist: 0.24,
            topScale: 0.9,
            capKind: SURFACE.metal,
          });
        }
        break;
      case 'pavilion':
        b.surface(SURFACE.solid, stone);
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2;
          b.cylinder(Math.cos(a) * 0.42, 0.26, Math.sin(a) * 0.42, 0.045, 0.85, 6);
        }
        b.cylinder(0, 1.11, 0, 0.54, 0.09, 16, { bottom: true });
        b.surface(SURFACE.metal, gold);
        b.dome(0, 1.2, 0, 0.45, 0.8, 5, 16);
        break;
      case 'observatory':
        b.surface(SURFACE.solid, stone);
        b.cylinder(0, 0.26, 0, 0.42, 0.7, 16);
        b.surface(SURFACE.metal, [0.66, 0.69, 0.72]);
        b.dome(0, 0.96, 0, 0.43, 1, 6, 18);
        b.surface(SURFACE.metal, gold);
        b.beam([0, 1.1, 0], [0.24, 1.72, 0.32], 0.15);
        break;
      case 'nexus':
        for (let i = 0; i < 3; i += 1) {
          const g = new THREE.TorusGeometry(0.5 - i * 0.12, 0.035, 6, 28);
          g.rotateX(i * 1.05);
          g.rotateY(i * 0.7);
          g.translate(0, 1.0, 0);
          b.append(g);
        }
        b.surface(SURFACE.accentLight, rgb(theme.palette.accent));
        b.append(new THREE.IcosahedronGeometry(0.15, 1).translate(0, 1.0, 0));
        break;
      default:
        b.prism([{ x: -0.19, z: 0.19 }, { x: 0.19, z: 0.19 }, { x: 0.19, z: -0.19 }, { x: -0.19, z: -0.19 }], 0.26, 2.35, { floors: 1, topScale: 0.62, capKind: SURFACE.metal });
        b.prism([{ x: -0.118, z: 0.118 }, { x: 0.118, z: 0.118 }, { x: 0.118, z: -0.118 }, { x: -0.118, z: -0.118 }], 2.35, 2.62, { floors: 1, topScale: 0.01, cap: false });
    }
  }
  return b.build();
}

function rotate(p: Vec2, a: number): Vec2 {
  return { x: p.x * Math.cos(a) + p.z * Math.sin(a), z: -p.x * Math.sin(a) + p.z * Math.cos(a) };
}

/** Rooftop star sculpture for highly starred repositories. */
export function buildStarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? 0.5 : 0.21;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 2 });
  g.translate(0, 0, -0.04);
  return g;
}

/** Streak tower: a tapering lattice spire around a light core. Unit height, scaled per streak. */
export function buildStreakTowerGeometry(height: number, theme: ThemeManifest): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const accent = rgb(theme.palette.accent);
  b.surface(SURFACE.solid, mixRgb([0.5, 0.49, 0.47], accent, 0.08));
  b.cylinder(0, 0, 0, 0.86, 0.16, 20);
  b.cylinder(0, 0.16, 0, 0.64, 0.16, 20);
  const legs = 6;
  const seg = Math.max(6, Math.round(height * 1.3));
  const radius = (t: number): number => 0.5 * Math.pow(1 - t, 1.4) + 0.07;
  b.surface(SURFACE.metal, mixRgb([0.72, 0.74, 0.77], accent, 0.18));
  for (let l = 0; l < legs; l += 1) {
    for (const dir of [1, -1]) {
      for (let i = 0; i < seg; i += 1) {
        const t0 = i / seg;
        const t1 = (i + 1) / seg;
        const a0 = (l / legs) * Math.PI * 2 + dir * t0 * 2.2;
        const a1 = (l / legs) * Math.PI * 2 + dir * t1 * 2.2;
        b.beam(
          [Math.cos(a0) * radius(t0), 0.3 + t0 * height, Math.sin(a0) * radius(t0)],
          [Math.cos(a1) * radius(t1), 0.3 + t1 * height, Math.sin(a1) * radius(t1)],
          0.03,
        );
      }
    }
  }
  b.surface(SURFACE.accentLight, accent);
  b.prism(circlePolygon(0.12, 8), 0.3, 0.3 + height * 0.94, { floors: 1, topScale: 0.35, cap: false });
  b.surface(SURFACE.beacon, [1, 0.12, 0.08]);
  b.box(0, height + 0.34, 0, 0.08, 0.08, 0.08);
  return b.build();
}

export function buildFountainGeometry(theme: ThemeManifest): THREE.BufferGeometry {
  const b = new GeometryBuilder();
  const stone = mixRgb(rgb('#bdb6aa'), rgb(theme.palette.buildingSecondary), 0.25);
  const water = rgb(theme.palette.water);
  b.surface(SURFACE.solid, stone);
  const rim = (r: number, y: number, h: number, t: number): void => {
    b.surface(SURFACE.solid, stone);
    const g = new THREE.LatheGeometry(
      [new THREE.Vector2(r - t, y), new THREE.Vector2(r - t, y + h), new THREE.Vector2(r, y + h), new THREE.Vector2(r, y)],
      32,
    );
    b.append(g);
  };
  b.cylinder(0, 0, 0, 2.3, 0.09, 32);
  rim(1.9, 0.05, 0.3, 0.16);
  b.surface(SURFACE.darkGlass, scaleRgb(water, 0.45));
  b.cylinder(0, 0.05, 0, 1.76, 0.2, 32);
  b.surface(SURFACE.solid, stone);
  b.cylinder(0, 0.2, 0, 0.2, 0.7, 12, { topScale: 0.7 });
  b.prism(circlePolygon(0.3, 20), 0.72, 0.95, { floors: 1, topScale: 2.4, smooth: true, cap: false });
  rim(0.74, 0.92, 0.06, 0.06);
  b.surface(SURFACE.darkGlass, scaleRgb(water, 0.45));
  b.cylinder(0, 0.9, 0, 0.68, 0.05, 24);
  b.surface(SURFACE.lamp, mixRgb(water, [1, 1, 1], 0.45), 1.2);
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    b.box(Math.cos(a) * 1.5, 0.25, Math.sin(a) * 1.5, 0.07, 0.02, 0.07);
  }
  return b.build();
}
