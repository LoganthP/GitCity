export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 extends Vec2 {
  y: number;
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function hashText(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Mulberry32 — same generator family as the city engine, so layouts stay deterministic per user. */
export function seededRandom(seed: number | string): () => number {
  let state = (typeof seed === 'string' ? hashText(seed) : seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function expandRect(r: Rect, by: number): Rect {
  return { minX: r.minX - by, maxX: r.maxX + by, minZ: r.minZ - by, maxZ: r.maxZ + by };
}

/** Distance from a point to a rectangle (0 when inside). */
export function distanceToRect(r: Rect, x: number, z: number): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX);
  const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

export function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.minX - pad < b.maxX && a.maxX + pad > b.minX && a.minZ - pad < b.maxZ && a.maxZ + pad > b.minZ
  );
}

export function pathLength(points: Vec2[], closed = false): number {
  let len = 0;
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return len;
}

/** Walks a polyline and returns evenly spaced samples with their heading. */
export function samplePath(
  points: Vec2[],
  spacing: number,
  closed = false,
  start = 0,
): Array<Vec2 & { dx: number; dz: number }> {
  const out: Array<Vec2 & { dx: number; dz: number }> = [];
  let next = start;
  let walked = 0;
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.z - a.z) / len;
    while (next <= walked + len) {
      const t = next - walked;
      out.push({ x: a.x + dx * t, z: a.z + dz * t, dx, dz });
      next += spacing;
    }
    walked += len;
  }
  return out;
}

/** Offsets a polyline to its right-hand side (traffic drives on the right). */
export function offsetPath(points: Vec2[], offset: number, closed = false): Vec2[] {
  const n = points.length;
  return points.map((p, i) => {
    const prev = closed ? points[(i - 1 + n) % n]! : points[Math.max(0, i - 1)]!;
    const next = closed ? points[(i + 1) % n]! : points[Math.min(n - 1, i + 1)]!;
    const len = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
    return {
      x: p.x - ((next.z - prev.z) / len) * offset,
      z: p.z + ((next.x - prev.x) / len) * offset,
    };
  });
}

/** Chaikin corner cutting; keeps end points fixed for open polylines. */
export function smoothPath(points: Vec2[], iterations = 2, closed = false): Vec2[] {
  let pts = points;
  for (let it = 0; it < iterations; it += 1) {
    if (pts.length < 3) return pts;
    const next: Vec2[] = closed ? [] : [pts[0]!];
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i += 1) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      next.push(
        { x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 },
        { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 },
      );
    }
    if (!closed) next.push(pts[pts.length - 1]!);
    pts = next;
  }
  return pts;
}

function lattice(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz);
  const b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1);
  const d = lattice(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise(x * f, z * f) * amp;
    f *= 2.03;
    amp *= 0.5;
  }
  return sum;
}
