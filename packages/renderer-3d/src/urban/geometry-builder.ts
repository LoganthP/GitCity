import * as THREE from 'three';
import type { Vec2 } from './math.js';

/**
 * Surface kinds understood by the city shader (see `materials.ts`). Packing the kind into a vertex
 * attribute lets whole districts — glass, brick, roofs, lamps, foliage — render in one draw call.
 */
export const SURFACE = {
  curtainGlass: 0,
  punched: 1,
  ribbon: 2,
  fins: 3,
  shoji: 4,
  lancet: 5,
  cyber: 6,
  storefront: 7,
  diagrid: 8,
  blueprint: 9,
  solid: 10,
  metal: 11,
  solar: 12,
  /** Glows with the window/lamp cycle (off by day). */
  lamp: 13,
  foliage: 14,
  roof: 15,
  brick: 16,
  /** Red aviation beacon, blinks at night. */
  beacon: 17,
  /** Language-coloured architectural light line. */
  accentLight: 18,
  /** Tinted by the per-instance colour (vehicle paint, clothing). */
  paint: 19,
  darkGlass: 20,
  tiles: 21,
  screen: 22,
  glassRail: 23,
  bark: 24,
} as const;

export type SurfaceKind = (typeof SURFACE)[keyof typeof SURFACE];

export type Color3 = readonly [number, number, number];

const scratchColor = new THREE.Color();

/** sRGB hex → linear RGB triple. */
export function rgb(hex: string): Color3 {
  scratchColor.set(hex);
  return [scratchColor.r, scratchColor.g, scratchColor.b];
}

export function mixRgb(a: Color3, b: Color3, t: number): Color3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scaleRgb(a: Color3, s: number): Color3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

type P3 = readonly [number, number, number];

export interface PrismOptions {
  /** Width of one facade bay in world units. */
  bay?: number;
  /** Number of floors covered by the walls. */
  floors?: number;
  /** First floor index, keeps window rows continuous across stacked volumes. */
  floor0?: number;
  topScale?: number;
  /** Rotation of the top ring relative to the bottom, radians. */
  twist?: number;
  cap?: boolean;
  bottom?: boolean;
  smooth?: boolean;
  capKind?: SurfaceKind;
  capColor?: Color3;
}

export class GeometryBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly data: number[] = [];
  private readonly index: number[] = [];

  kind: SurfaceKind = SURFACE.solid;
  tint: Color3 = [0.8, 0.8, 0.8];
  seed = 0;
  /** Row in the building state texture, or -1 for scenery. */
  building = -1;
  extra = 0;

  /** Local → world placement applied to every vertex. */
  private readonly matrix = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector3();

  get vertexCount(): number {
    return this.position.length / 3;
  }

  get triangleCount(): number {
    return this.index.length / 3;
  }

  place(x: number, y: number, z: number, yaw = 0, scale = 1): this {
    this.matrix.makeRotationY(yaw).scale(this.v.set(scale, scale, scale)).setPosition(x, y, z);
    return this;
  }

  surface(kind: SurfaceKind, tint?: Color3, extra = 0): this {
    this.kind = kind;
    if (tint) this.tint = tint;
    this.extra = extra;
    return this;
  }

  private vertex(p: P3, nx: number, ny: number, nz: number, u: number, v: number): number {
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.matrix);
    this.n.set(nx, ny, nz);
    // Degenerate slivers get a valid normal so they can never shade to NaN.
    if (!(this.n.lengthSq() > 1e-8)) this.n.set(0, 1, 0);
    this.n.transformDirection(this.matrix);
    this.position.push(this.v.x, this.v.y, this.v.z);
    this.normal.push(this.n.x, this.n.y, this.n.z);
    this.uv.push(u, v);
    this.color.push(this.tint[0], this.tint[1], this.tint[2]);
    this.data.push(this.kind, this.seed, this.building, this.extra);
    return this.position.length / 3 - 1;
  }

  /** Counter-clockwise quad (seen from outside). */
  quad(a: P3, b: P3, c: P3, d: P3, u0 = 0, v0 = 0, u1 = 1, v1 = 1): this {
    // Use the diagonals so slightly twisted quads still get a sensible normal.
    const e1x = c[0] - a[0];
    const e1y = c[1] - a[1];
    const e1z = c[2] - a[2];
    const e2x = d[0] - b[0];
    const e2y = d[1] - b[1];
    const e2z = d[2] - b[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const i = this.vertex(a, nx, ny, nz, u0, v0);
    this.vertex(b, nx, ny, nz, u1, v0);
    this.vertex(c, nx, ny, nz, u1, v1);
    this.vertex(d, nx, ny, nz, u0, v1);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }

  triangle(a: P3, b: P3, c: P3): this {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const len = Math.hypot(nx, ny, nz) || 1;
    const i = this.vertex(a, nx / len, ny / len, nz / len, 0, 0);
    this.vertex(b, nx / len, ny / len, nz / len, 1, 0);
    this.vertex(c, nx / len, ny / len, nz / len, 0.5, 1);
    this.index.push(i, i + 1, i + 2);
    return this;
  }

  /**
   * Extrudes a convex polygon given in the XZ plane. Wall UVs are expressed in whole
   * bays × floors, so windows are never sliced at a corner.
   */
  prism(polygon: Vec2[], y0: number, y1: number, options: PrismOptions = {}): this {
    const { bay = 0.62, topScale = 1, twist = 0, cap = true, smooth = false } = options;
    const floors = options.floors ?? Math.max(1, Math.round((y1 - y0) / 0.62));
    const floor0 = options.floor0 ?? 0;
    let area = 0;
    polygon.forEach((p, i) => {
      const q = polygon[(i + 1) % polygon.length]!;
      area += p.x * q.z - q.x * p.z;
    });
    // Outward faces need clockwise order in XZ (z points towards the viewer).
    const base = area > 0 ? [...polygon].reverse() : polygon;
    const cx = base.reduce((s, p) => s + p.x, 0) / base.length;
    const cz = base.reduce((s, p) => s + p.z, 0) / base.length;
    const cos = Math.cos(twist) * topScale;
    const sin = Math.sin(twist) * topScale;
    const top = base.map((p) => ({
      x: cx + (p.x - cx) * cos + (p.z - cz) * sin,
      z: cz - (p.x - cx) * sin + (p.z - cz) * cos,
    }));
    const n = base.length;
    let u = 0;
    const slope = (y1 - y0) || 1;
    const lean = 1 - topScale;
    for (let i = 0; i < n; i += 1) {
      const a = base[i]!;
      const b = base[(i + 1) % n]!;
      const ta = top[i]!;
      const tb = top[(i + 1) % n]!;
      const width = Math.hypot(b.x - a.x, b.z - a.z);
      const bays = smooth ? width / bay : Math.max(1, Math.round(width / bay));
      if (smooth) {
        const nrm = (p: Vec2): [number, number, number] => {
          const r = Math.hypot(p.x - cx, p.z - cz) || 1;
          const ny = (r * lean) / slope;
          const l = Math.hypot(1, ny);
          return [(p.x - cx) / r / l, ny / l, (p.z - cz) / r / l];
        };
        const na = nrm(a);
        const nb = nrm(b);
        const k = this.vertex([a.x, y0, a.z], na[0], na[1], na[2], u, floor0);
        this.vertex([b.x, y0, b.z], nb[0], nb[1], nb[2], u + bays, floor0);
        this.vertex([tb.x, y1, tb.z], nb[0], nb[1], nb[2], u + bays, floor0 + floors);
        this.vertex([ta.x, y1, ta.z], na[0], na[1], na[2], u, floor0 + floors);
        this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
        u += bays;
      } else {
        this.quad(
          [a.x, y0, a.z],
          [b.x, y0, b.z],
          [tb.x, y1, tb.z],
          [ta.x, y1, ta.z],
          u,
          floor0,
          u + bays,
          floor0 + floors,
        );
        u += bays + 7;
      }
    }
    const fan = (ring: Vec2[], y: number, up: boolean): void => {
      const start = this.position.length / 3;
      for (const p of ring) this.vertex([p.x, y, p.z], 0, up ? 1 : -1, 0, p.x, p.z);
      for (let i = 1; i < ring.length - 1; i += 1) {
        if (up) this.index.push(start, start + i, start + i + 1);
        else this.index.push(start, start + i + 1, start + i);
      }
    };
    if (cap && topScale > 0.001) {
      const { kind, tint } = this;
      this.kind = options.capKind ?? SURFACE.roof;
      this.tint = options.capColor ?? tint;
      fan(top, y1, true);
      this.kind = kind;
      this.tint = tint;
    }
    if (options.bottom) fan(base, y0, false);
    return this;
  }

  box(
    cx: number,
    y0: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    options: PrismOptions = {},
  ): this {
    return this.prism(rectPolygon(w, d, cx, cz), y0, y0 + h, {
      floors: 1,
      capKind: this.kind,
      bottom: true,
      ...options,
    });
  }

  cylinder(
    cx: number,
    y0: number,
    cz: number,
    radius: number,
    h: number,
    sides = 12,
    options: PrismOptions = {},
  ): this {
    return this.prism(circlePolygon(radius, sides, cx, cz), y0, y0 + h, {
      floors: 1,
      smooth: true,
      capKind: this.kind,
      ...options,
    });
  }

  cone(cx: number, y0: number, cz: number, radius: number, h: number, sides = 10, smooth = true): this {
    return this.prism(circlePolygon(radius, sides, cx, cz), y0, y0 + h, {
      floors: 1,
      smooth,
      topScale: 0.0001,
      cap: false,
    });
  }

  dome(cx: number, y0: number, cz: number, radius: number, squash = 1, rings = 6, sides = 18): this {
    const start = this.position.length / 3;
    for (let r = 0; r <= rings; r += 1) {
      const phi = (r / rings) * (Math.PI / 2);
      for (let s = 0; s <= sides; s += 1) {
        const a = (s / sides) * Math.PI * 2;
        const nx = Math.cos(a) * Math.cos(phi);
        const nz = Math.sin(a) * Math.cos(phi);
        const ny = Math.sin(phi);
        this.vertex(
          [cx + nx * radius, y0 + ny * radius * squash, cz + nz * radius],
          nx,
          ny,
          nz,
          (s / sides) * 12,
          (r / rings) * 5,
        );
      }
    }
    const stride = sides + 1;
    for (let r = 0; r < rings; r += 1) {
      for (let s = 0; s < sides; s += 1) {
        const k = start + r * stride + s;
        this.index.push(k, k + stride, k + stride + 1, k, k + stride + 1, k + 1);
      }
    }
    return this;
  }

  /** Square beam between two points. */
  beam(a: P3, b: P3, thickness: number): this {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    if (len < 1e-5) return this;
    dir.divideScalar(len);
    const up = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(thickness / 2);
    const top = new THREE.Vector3().crossVectors(right, dir).normalize().multiplyScalar(thickness / 2);
    const corner = (p: P3, r: number, t: number): P3 => [
      p[0] + right.x * r + top.x * t,
      p[1] + right.y * r + top.y * t,
      p[2] + right.z * r + top.z * t,
    ];
    const ring = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    for (let i = 0; i < 4; i += 1) {
      const [r0, t0] = ring[i]!;
      const [r1, t1] = ring[(i + 1) % 4]!;
      this.quad(corner(a, r1, t1), corner(a, r0, t0), corner(b, r0, t0), corner(b, r1, t1));
    }
    return this;
  }

  /** Appends any Three.js geometry (positions + normals) using the current surface. */
  append(geometry: THREE.BufferGeometry, transform?: THREE.Matrix4): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      if (transform) {
        p.applyMatrix4(transform);
        n.transformDirection(transform);
      }
      this.index.push(this.vertex([p.x, p.y, p.z], n.x, n.y, n.z, 0, 0));
    }
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('aCity', new THREE.Float32BufferAttribute(this.data, 4));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

export function rectPolygon(w: number, d: number, cx = 0, cz = 0): Vec2[] {
  return [
    { x: cx - w / 2, z: cz + d / 2 },
    { x: cx + w / 2, z: cz + d / 2 },
    { x: cx + w / 2, z: cz - d / 2 },
    { x: cx - w / 2, z: cz - d / 2 },
  ];
}

export function chamferPolygon(w: number, d: number, cut: number, cx = 0, cz = 0): Vec2[] {
  const x = w / 2;
  const z = d / 2;
  return [
    { x: cx - x + cut, z: cz + z },
    { x: cx + x - cut, z: cz + z },
    { x: cx + x, z: cz + z - cut },
    { x: cx + x, z: cz - z + cut },
    { x: cx + x - cut, z: cz - z },
    { x: cx - x + cut, z: cz - z },
    { x: cx - x, z: cz - z + cut },
    { x: cx - x, z: cz + z - cut },
  ];
}

export function circlePolygon(r: number, sides: number, cx = 0, cz = 0, rz = r): Vec2[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = -(i / sides) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * rz };
  });
}

export function rotatePolygon(p: Vec2[], angle: number): Vec2[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return p.map((q) => ({ x: q.x * c + q.z * s, z: -q.x * s + q.z * c }));
}

export function scalePolygon(p: Vec2[], k: number): Vec2[] {
  return p.map((q) => ({ x: q.x * k, z: q.z * k }));
}
